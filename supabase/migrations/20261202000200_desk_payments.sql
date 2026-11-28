-- Frozen and removed members paying at the desk (owner's decisions of
-- 2026-11-28). Members who are frozen or removed can't pay in the app; they
-- pay at the desk, and that payment is what brings them back:
--
--   * a frozen member's payment ends the freeze (its last day becomes
--     yesterday), so their months start again from today;
--   * a removed member's payment makes them a member again, with a new
--     membership whose dues start on the day staff pick ("Due from"), and
--     that payment as its first. What they left unpaid on the old
--     membership is no longer counted anywhere.

-- ---- 1. record_payment can end the freeze ----------------------------------

drop function public.record_payment(uuid, uuid, smallint, smallint, integer, public.payment_method, date, text, text, jsonb);

create function public.record_payment(
  member_id uuid,
  membership_id uuid,
  first_period smallint,
  months smallint,
  amount_paise integer,
  method public.payment_method,
  paid_on date,
  receipt_number text,
  note text,
  new_due_changes jsonb,
  end_freeze boolean default false
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  gym_today date := (now() at time zone 'Asia/Kolkata')::date;
  payment uuid;
begin
  if record_payment.months is null or record_payment.months not between 1 and 24 then
    raise exception 'Pick how long this pays for.' using errcode = 'P0001';
  end if;
  if coalesce(record_payment.end_freeze, false) then
    -- The freeze holding them today ends yesterday (a freeze that began
    -- today keeps just today: its end can't come before its start). The app
    -- worked out the months on the form the same way.
    update public.membership_freezes f
    set ends_on = greatest(f.starts_on, gym_today - 1)
    where f.membership_id = record_payment.membership_id
      and f.starts_on <= gym_today
      and (f.ends_on is null or f.ends_on >= gym_today);
  end if;
  if new_due_changes is not null then
    if exists (
      select 1 from public.payments p
      where p.membership_id = record_payment.membership_id
        and not exists (select 1 from public.payment_voids v where v.payment_id = p.id)
    ) then
      raise exception 'Due from is only for the first payment.' using errcode = 'P0001';
    end if;
    update public.memberships set due_changes = new_due_changes
    where id = record_payment.membership_id;
  end if;
  insert into public.payments (
    member_id, membership_id, first_period, months, amount_paise, method,
    paid_on, receipt_number, note
  )
  values (
    record_payment.member_id, record_payment.membership_id,
    record_payment.first_period, record_payment.months,
    record_payment.amount_paise, record_payment.method,
    record_payment.paid_on, record_payment.receipt_number, record_payment.note
  )
  returning id into payment;
  return payment;
end;
$$;
grant execute on function public.record_payment(uuid, uuid, smallint, smallint, integer, public.payment_method, date, text, text, jsonb, boolean) to authenticated;

-- ---- 2. Rejoining with a payment -------------------------------------------

-- Makes a removed member a member again and records their first payment,
-- together. Dues start on `dues_from` (null: the day they paid). Returns
-- { "membershipId": uuid, "paymentId": uuid }.
create function public.rejoin_and_pay(
  target_member uuid,
  price_list uuid,
  cardio boolean,
  fee_paise integer,
  months smallint,
  amount_paise integer,
  method public.payment_method,
  paid_on date,
  receipt_number text,
  note text,
  dues_from date
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  membership uuid;
  payment uuid;
begin
  if rejoin_and_pay.months is null or rejoin_and_pay.months not between 1 and 24 then
    raise exception 'Pick how long this pays for.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.memberships
    where member_id = target_member and ended_on is null
  ) then
    raise exception 'They are a member already. Record the payment as usual.'
      using errcode = 'P0001';
  end if;

  update public.members set is_active = true where id = target_member;
  if not found then
    raise exception 'That member no longer exists.' using errcode = 'P0002';
  end if;
  membership := public.start_membership(
    target_member, coalesce(dues_from, paid_on), null, rejoin_and_pay.fee_paise
  );
  update public.memberships
  set price_list_id = rejoin_and_pay.price_list,
      cardio = coalesce(rejoin_and_pay.cardio, false) and rejoin_and_pay.price_list is not null,
      due_changes = case
        when dues_from is null then '[]'::jsonb
        else jsonb_build_array(jsonb_build_object('from_period', 0, 'due_on', dues_from))
      end
  where id = membership;

  payment := public.record_payment(
    target_member, membership, 0::smallint, rejoin_and_pay.months,
    rejoin_and_pay.amount_paise, rejoin_and_pay.method, rejoin_and_pay.paid_on,
    rejoin_and_pay.receipt_number, rejoin_and_pay.note, null
  );
  return jsonb_build_object('membershipId', membership, 'paymentId', payment);
end;
$$;
grant execute on function public.rejoin_and_pay(uuid, uuid, boolean, integer, smallint, integer, public.payment_method, date, text, text, date) to authenticated;
