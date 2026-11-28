-- Staff choose which Google account a member uses, at any time.
--
-- Until now a member could get an account only once: through a claim link,
-- or by linking a waiting guest, and never changed after. Now the owner or a
-- manager types the email on the member's page:
--   * an account with that email has signed in already: linked at once;
--   * nobody has signed in with it yet: kept as pending_email, and the first
--     Google sign-in with it links the member;
--   * left empty: the member is unlinked.
-- Whatever account the member had before goes back to waiting as a guest
-- (staff keep their role), so it can be given to someone else.

-- Gmail ignores dots and anything after a plus in the part before the @, so
-- rahul.sharma@gmail.com and RahulSharma+gym@gmail.com are one account.
-- Other domains are compared whole, ignoring case.
create function public.email_key(address text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when split_part(lower(trim(address)), '@', 2) in ('gmail.com', 'googlemail.com')
      then replace(split_part(split_part(lower(trim(address)), '@', 1), '+', 1), '.', '')
           || '@gmail.com'
    else lower(trim(address))
  end;
$$;

alter table public.members add column pending_email text
  check (
    pending_email is null
    or (pending_email = lower(pending_email)
        and length(pending_email) <= 254
        and pending_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
  );

-- One member waits for any one account.
create unique index members_pending_email_key
  on public.members (public.email_key(pending_email))
  where pending_email is not null;

-- Not in the column grants: it changes only through set_member_account.
-- Linking by any route (claim link, the Guests page) ends the wait.
create function public.members_clear_pending_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.profile_id is not null then
    new.pending_email := null;
  end if;
  return new;
end;
$$;

create trigger members_clear_pending_email
  before insert or update of profile_id, pending_email on public.members
  for each row execute function public.members_clear_pending_email();

-- Sets, changes or clears the account a member signs in with. Returns
-- 'linked', 'waiting' or 'unlinked'.
create function public.set_member_account(target_member uuid, account_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.members%rowtype;
  wanted text := nullif(lower(trim(account_email)), '');
  account public.profiles%rowtype;
  other_code text;
begin
  if not public.has_role('owner', 'manager') then
    raise exception 'Only the owner or a manager can change a member''s account' using errcode = '42501';
  end if;

  select * into m from public.members where id = target_member for update;
  if not found then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;

  if wanted is not null then
    if length(wanted) > 254 or wanted !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'Enter a full email address, like name@gmail.com' using errcode = '22023';
    end if;

    select * into account from public.profiles
    where public.email_key(email) = public.email_key(wanted)
    order by created_at
    limit 1;

    -- Already so: nothing to change.
    if account.id is not null and account.id = m.profile_id then
      return 'linked';
    end if;
    if account.id is null and m.profile_id is null
       and public.email_key(m.pending_email) = public.email_key(wanted) then
      return 'waiting';
    end if;

    if account.id is not null then
      if not account.is_active then
        raise exception 'That account is switched off. Switch it back on in Team first' using errcode = 'P0001';
      end if;
      select member_code into other_code from public.members where profile_id = account.id;
      if found then
        raise exception 'That account is already linked to %. Remove it there first', other_code using errcode = 'P0001';
      end if;
    else
      select member_code into other_code from public.members
      where public.email_key(pending_email) = public.email_key(wanted) and id <> m.id;
      if found then
        raise exception '% is already waiting for that email. Remove it there first', other_code using errcode = 'P0001';
      end if;
    end if;
  elsif m.profile_id is null and m.pending_email is null then
    return 'unlinked';
  end if;

  update public.members
  set profile_id = account.id,
      pending_email = case when account.id is null then wanted end
  where id = m.id;

  -- The old account stays (it is a Google sign-in, not gym data) and goes
  -- back to waiting as a guest. Staff accounts keep their role.
  if m.profile_id is not null then
    update public.profiles set role = 'guest'
    where id = m.profile_id and role = 'member';
  end if;

  if account.id is not null then
    update public.profiles set role = 'member'
    where id = account.id and role = 'guest';
    update public.claim_tokens set revoked_at = now()
    where member_id = m.id and used_at is null and revoked_at is null;
    return 'linked';
  end if;

  return case when wanted is null then 'unlinked' else 'waiting' end;
end;
$$;

revoke all on function public.set_member_account(uuid, text) from public, anon;
grant execute on function public.set_member_account(uuid, text) to authenticated;

-- First sign-in. As before, everyone starts as a guest; now, if staff typed
-- this email on a member's page, that member is linked straight away. Google
-- is the only sign-in and it has verified the address; the provider check
-- keeps it that way should another sign-in method ever be switched on.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 120),
    new.email
  );

  if new.email is not null
     and coalesce(new.raw_app_meta_data ->> 'provider', '') = 'google' then
    update public.members set profile_id = new.id
    where public.email_key(pending_email) = public.email_key(new.email)
      and pending_email is not null
      and profile_id is null;
    if found then
      update public.profiles set role = 'member' where id = new.id;
    end if;
  end if;

  return new;
end;
$$;
