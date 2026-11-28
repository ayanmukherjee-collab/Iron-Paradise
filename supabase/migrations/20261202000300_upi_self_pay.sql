-- Members paying in the app over UPI (owner's decisions of 2026-11-28).
--
-- No payment gateway: the app opens the member's UPI app (Google Pay,
-- PhonePe, Paytm) with the gym's business UPI ID and the amount filled in,
-- and the member enters their PIN. The app can't see whether the money
-- arrived, so the member then tells the desk ("I've paid", with the UPI
-- reference if they like). That is a payment claim. The owner or a manager
-- checks their business UPI app and confirms it, which records an ordinary
-- UPI payment, or rejects it with a reason the member sees.
--
-- Removed and frozen members can't pay in the app: they see the desk.

-- ---- 1. The gym's UPI ID --------------------------------------------------

alter table public.gym_settings
  add column upi_id text
    check (upi_id is null or upi_id ~ '^[A-Za-z0-9._-]{2,100}@[A-Za-z]{2,64}$'),
  add column upi_name text
    check (upi_name is null or length(trim(upi_name)) between 1 and 60);
grant update (upi_id, upi_name) on table public.gym_settings to authenticated;

create or replace function public.pay_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'cardioPaise', s.cardio_paise,
    'upiId', s.upi_id,
    'upiName', s.upi_name
  )
  from public.gym_settings s;
$$;

-- ---- 2. Payment claims ------------------------------------------------------

create type public.payment_claim_status as enum ('pending', 'rejected');

create table public.payment_claims (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null,
  membership_id uuid not null,
  months smallint not null check (months between 1 and 24),
  amount_paise integer not null check (amount_paise between 1 and 10000000),
  -- The 12-digit UPI reference (UTR), if the member gave it.
  utr text check (utr is null or utr ~ '^[0-9]{12}$'),
  status public.payment_claim_status not null default 'pending',
  reject_reason text check (reject_reason is null or length(reject_reason) <= 200),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles (id),
  decided_at timestamptz,
  foreign key (membership_id, member_id)
    references public.memberships (id, member_id) on delete cascade
);
alter table public.payment_claims enable row level security;
revoke all on table public.payment_claims from anon, authenticated;

-- One waiting at a time per member.
create unique index payment_claims_one_pending
  on public.payment_claims (member_id) where status = 'pending';
create index payment_claims_membership_idx on public.payment_claims (membership_id);

create trigger payment_claims_stamp_created_at
  before insert on public.payment_claims
  for each row execute function public.stamp_server_time('created_at');

create policy "payment_claims: read own"
  on public.payment_claims for select to authenticated
  using (member_id = (select public.own_member_id()));
create policy "payment_claims: owner and manager read"
  on public.payment_claims for select to authenticated
  using ((select public.has_role('owner', 'manager')));
create policy "payment_claims: members claim their own"
  on public.payment_claims for insert to authenticated
  with check (
    member_id = (select public.own_member_id())
    and status = 'pending'
    and decided_by is null
    and decided_at is null
    and reject_reason is null
  );
create policy "payment_claims: owner and manager decide"
  on public.payment_claims for update to authenticated
  using ((select public.has_role('owner', 'manager')))
  with check ((select public.has_role('owner', 'manager')));
create policy "payment_claims: withdraw own"
  on public.payment_claims for delete to authenticated
  using (member_id = (select public.own_member_id()));
create policy "payment_claims: owner and manager clear"
  on public.payment_claims for delete to authenticated
  using ((select public.has_role('owner', 'manager')));

grant select, insert, delete on table public.payment_claims to authenticated;
grant update (status, reject_reason, decided_by, decided_at)
  on table public.payment_claims to authenticated;

-- ---- 3. Members: telling the desk they paid --------------------------------

create function public.submit_payment_claim(
  months smallint,
  amount_paise integer,
  utr text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  gym_today date := (now() at time zone 'Asia/Kolkata')::date;
  me uuid := public.own_member_id();
  membership uuid;
  claim uuid;
begin
  if me is null then
    raise exception 'Only members can pay in the app.' using errcode = 'P0001';
  end if;
  select ms.id into membership
  from public.memberships ms
  join public.members m on m.id = ms.member_id
  where ms.member_id = me and ms.ended_on is null and m.is_active;
  if membership is null then
    raise exception 'Please pay at the front desk.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.membership_freezes f
    where f.membership_id = membership
      and f.starts_on <= gym_today
      and (f.ends_on is null or f.ends_on >= gym_today)
  ) then
    raise exception 'Your membership is on hold. Please pay at the front desk.'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.payment_claims
    where member_id = me and status = 'pending'
  ) then
    raise exception 'The desk is still checking your last payment.'
      using errcode = 'P0001';
  end if;

  -- An old rejected claim has been read by now.
  delete from public.payment_claims where member_id = me and status = 'rejected';

  insert into public.payment_claims (member_id, membership_id, months, amount_paise, utr)
  values (me, membership, submit_payment_claim.months, submit_payment_claim.amount_paise,
          nullif(trim(coalesce(submit_payment_claim.utr, '')), ''))
  returning id into claim;
  return claim;
end;
$$;
grant execute on function public.submit_payment_claim(smallint, integer, text) to authenticated;

-- ---- 4. The desk: confirming or rejecting ----------------------------------

-- Records the claim as a UPI payment and clears it. The app sends the
-- member's oldest unpaid month as worked out now, so a claim never skips
-- months, and the amount and day actually received.
create function public.confirm_payment_claim(
  claim uuid,
  first_period smallint,
  amount_paise integer,
  paid_on date
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c public.payment_claims%rowtype;
  payment uuid;
begin
  select * into c from public.payment_claims where id = claim for update;
  if not found or c.status <> 'pending' then
    raise exception 'That payment is no longer waiting.' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.memberships
    where id = c.membership_id and ended_on is null
  ) then
    raise exception 'Their membership has ended since. Record this at the desk instead.'
      using errcode = 'P0001';
  end if;

  payment := public.record_payment(
    c.member_id, c.membership_id, confirm_payment_claim.first_period, c.months,
    confirm_payment_claim.amount_paise, 'upi', confirm_payment_claim.paid_on,
    c.utr, 'Paid in the app', null
  );
  delete from public.payment_claims where id = claim;
  return payment;
end;
$$;
grant execute on function public.confirm_payment_claim(uuid, smallint, integer, date) to authenticated;

create function public.reject_payment_claim(claim uuid, reason text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.payment_claims
  set status = 'rejected',
      reject_reason = left(trim(reason), 200),
      decided_by = auth.uid(),
      decided_at = now()
  where id = claim and status = 'pending';
  if not found then
    raise exception 'That payment is no longer waiting.' using errcode = 'P0002';
  end if;
end;
$$;
grant execute on function public.reject_payment_claim(uuid, text) to authenticated;
