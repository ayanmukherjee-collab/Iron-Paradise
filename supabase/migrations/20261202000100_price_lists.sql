-- Price lists (owner's decision of 2026-11-28).
--
-- Plans stay a name and a length. A price list gives a price to some of
-- them (₹600 for 1 month, ₹1,600 for 3, ₹3,200 for 6), and each member is
-- given one list. The app suggests amounts from it: on the member's own pay
-- screen and at the desk. A payment is still the money received plus how
-- many months it pays for; prices never decide which months are paid.
--
-- A member's monthly fee (membership_fees, which the ledger reads) is their
-- list's 1-month price, plus the cardio add-on when they have it. The app
-- writes the fee rows whenever a list, its 1-month price, a member's list or
-- the cardio price changes, so the ledger itself is unchanged.
--
-- Cardio is an add-on at so much a month (₹200), for any plan: 3 months on
-- the ₹600 list with cardio is ₹1,600 + 3 × ₹200.

-- ---- 1. Lists and their prices ----------------------------------------------

create table public.price_lists (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 60),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.price_lists enable row level security;
revoke all on table public.price_lists from anon, authenticated;

create trigger price_lists_touch_updated_at
  before update on public.price_lists
  for each row execute function public.touch_updated_at();

create policy "price_lists: signed-in members and staff read"
  on public.price_lists for select to authenticated
  using ((select public.has_role('owner', 'manager', 'trainer', 'member')));
create policy "price_lists: owner adds"
  on public.price_lists for insert to authenticated
  with check ((select public.has_role('owner')));
create policy "price_lists: owner edits"
  on public.price_lists for update to authenticated
  using ((select public.has_role('owner')))
  with check ((select public.has_role('owner')));

grant select, insert on table public.price_lists to authenticated;
grant update (name, is_active) on table public.price_lists to authenticated;

-- One price per plan on a list; a plan with no row isn't on that list.
create table public.price_list_prices (
  price_list_id uuid not null references public.price_lists (id) on delete cascade,
  plan_id uuid not null references public.plans (id),
  price_paise integer not null check (price_paise between 0 and 10000000),
  primary key (price_list_id, plan_id)
);
alter table public.price_list_prices enable row level security;
revoke all on table public.price_list_prices from anon, authenticated;

create index price_list_prices_plan_idx on public.price_list_prices (plan_id);

create policy "price_list_prices: signed-in members and staff read"
  on public.price_list_prices for select to authenticated
  using ((select public.has_role('owner', 'manager', 'trainer', 'member')));
create policy "price_list_prices: owner adds"
  on public.price_list_prices for insert to authenticated
  with check ((select public.has_role('owner')));
create policy "price_list_prices: owner removes"
  on public.price_list_prices for delete to authenticated
  using ((select public.has_role('owner')));

grant select, insert, delete on table public.price_list_prices to authenticated;

-- ---- 2. Which list a member is on, and cardio ------------------------------

alter table public.memberships
  add column price_list_id uuid references public.price_lists (id),
  add column cardio boolean not null default false;

create index memberships_price_list_idx
  on public.memberships (price_list_id) where ended_on is null;

-- Owners and managers set these, like the fee (the existing
-- "memberships: owner and manager edit" policy).
grant update (price_list_id, cardio) on table public.memberships to authenticated;

alter table public.gym_settings
  add column cardio_paise integer not null default 20000
    check (cardio_paise between 0 and 1000000);
grant update (cardio_paise) on table public.gym_settings to authenticated;

-- What a member's own pay screen needs from the gym's settings, which only
-- staff can read. Later migrations add to it.
create function public.pay_settings()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('cardioPaise', s.cardio_paise)
  from public.gym_settings s;
$$;
revoke all on function public.pay_settings() from public, anon;
grant execute on function public.pay_settings() to authenticated;

-- ---- 3. Saving a list ------------------------------------------------------

-- Creates or updates a list and replaces its prices, and writes the fee
-- changes that follow from a new 1-month price, all at once. The app works
-- out each member's new fee and the day it applies from (the month they are
-- in now, members/billing.ts feeChangeEffectiveFrom):
--   prices:      [{ "plan_id": uuid, "price_paise": n }, …]
--   fee_changes: [{ "membership_id": uuid, "fee_paise": n, "effective_from": date }, …]
create function public.save_price_list(
  target uuid,
  name text,
  is_active boolean,
  prices jsonb,
  fee_changes jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  list uuid := target;
begin
  if not exists (
    select 1
    from jsonb_array_elements(coalesce(prices, '[]'::jsonb)) e
    join public.plans p on p.id = (e ->> 'plan_id')::uuid
    where p.duration_months = 1
  ) then
    raise exception 'Give the list a price for 1 month: it is the monthly fee.'
      using errcode = 'P0001';
  end if;

  if list is null then
    insert into public.price_lists (name, is_active)
    values (trim(save_price_list.name), coalesce(save_price_list.is_active, true))
    returning id into list;
  else
    update public.price_lists
    set name = trim(save_price_list.name),
        is_active = coalesce(save_price_list.is_active, true)
    where id = list;
    if not found then
      raise exception 'That price list no longer exists.' using errcode = 'P0002';
    end if;
    delete from public.price_list_prices where price_list_id = list;
  end if;

  insert into public.price_list_prices (price_list_id, plan_id, price_paise)
  select list, (e ->> 'plan_id')::uuid, (e ->> 'price_paise')::integer
  from jsonb_array_elements(prices) e;

  insert into public.membership_fees (membership_id, fee_paise, effective_from, note, set_by)
  select (c ->> 'membership_id')::uuid,
         (c ->> 'fee_paise')::integer,
         (c ->> 'effective_from')::date,
         left(format('Price list %s', trim(save_price_list.name)), 200),
         auth.uid()
  from jsonb_array_elements(coalesce(fee_changes, '[]'::jsonb)) c
  join public.memberships ms
    on ms.id = (c ->> 'membership_id')::uuid
   and ms.price_list_id = list
   and ms.ended_on is null;

  return list;
end;
$$;
grant execute on function public.save_price_list(uuid, text, boolean, jsonb, jsonb) to authenticated;

-- ---- 4. Putting a member on a list -----------------------------------------

-- Sets the list and cardio on a member's open membership and, when the fee
-- changes, writes it from `effective_from`. A null list means a custom fee.
create function public.set_price_list(
  target_member uuid,
  price_list uuid,
  cardio boolean,
  fee_paise integer,
  effective_from date,
  note text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  membership uuid;
begin
  select id into membership from public.memberships
  where member_id = target_member and ended_on is null;
  if membership is null then
    raise exception 'This member has no current membership. Reactivate them first.'
      using errcode = 'P0001';
  end if;

  update public.memberships
  set price_list_id = set_price_list.price_list,
      cardio = coalesce(set_price_list.cardio, false)
  where id = membership;

  if set_price_list.fee_paise is not null then
    insert into public.membership_fees (membership_id, fee_paise, effective_from, note, set_by)
    values (membership, set_price_list.fee_paise, set_price_list.effective_from,
            nullif(left(trim(coalesce(set_price_list.note, '')), 200), ''), auth.uid());
  end if;
end;
$$;
grant execute on function public.set_price_list(uuid, uuid, boolean, integer, date, text) to authenticated;

-- Puts many members on a list at once, without touching their fees: for the
-- first setup, everyone already paying the list's monthly price (the app
-- picks them). Members already on a list are left alone. Returns how many.
create function public.assign_price_list(
  price_list uuid,
  cardio boolean,
  member_ids uuid[]
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  n integer;
begin
  update public.memberships ms
  set price_list_id = assign_price_list.price_list,
      cardio = coalesce(assign_price_list.cardio, false)
  where ms.member_id = any (member_ids)
    and ms.ended_on is null
    and ms.price_list_id is null;
  get diagnostics n = row_count;
  return n;
end;
$$;
grant execute on function public.assign_price_list(uuid, boolean, uuid[]) to authenticated;

-- ---- 5. The gym's three lists (owner, 2026-11-28) -------------------------

-- Priced against whichever offered plan has each length; a length with no
-- plan is left off and can be added in Settings.
insert into public.price_lists (name) values
  ('₹600 a month'), ('₹500 a month'), ('₹400 a month');

insert into public.price_list_prices (price_list_id, plan_id, price_paise)
select l.id, p.id, v.price_paise
from (values
  ('₹600 a month', 1, 60000), ('₹600 a month', 3, 160000), ('₹600 a month', 6, 320000),
  ('₹500 a month', 1, 50000), ('₹500 a month', 3, 150000), ('₹500 a month', 6, 300000),
  ('₹400 a month', 1, 40000), ('₹400 a month', 3, 120000), ('₹400 a month', 6, 240000)
) as v (list_name, months, price_paise)
join public.price_lists l on l.name = v.list_name
join lateral (
  select id from public.plans
  where duration_months = v.months and is_active
  order by created_at, id
  limit 1
) p on true;
