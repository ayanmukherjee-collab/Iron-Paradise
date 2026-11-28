-- The desk's "To confirm" list reads each claim with its member's name
-- (payment_claims → members). The Data API only follows a foreign key that
-- joins the two tables directly, and the claim's only key went through
-- memberships, so the list (and the staff Home with it) failed to load.

alter table public.payment_claims
  add constraint payment_claims_member_id_fkey
    foreign key (member_id) references public.members (id) on delete cascade;

create index payment_claims_member_idx on public.payment_claims (member_id);

-- Have the Data API pick up the new relationship straight away.
notify pgrst, 'reload schema';
