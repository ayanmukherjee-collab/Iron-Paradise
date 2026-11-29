// Mirrors src/app/app/members/[id]/page.tsx.
import { useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { VisitCharts } from "@/attendance/components/visit-charts";
import { roleLabels } from "@/auth/permissions";
import { memberAccountRoles } from "@/auth/roles";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm, messageOf } from "@/components/ui/action-form";
import { BackLink } from "@/components/ui/back-link";
import { Disclosure } from "@/components/ui/disclosure";
import { Checkbox, Field, inputClass } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { Row } from "@/components/ui/setting-row";
import { gym } from "@/content/landing";
import {
  formatDate,
  formatDateTime,
  formatShortDate,
  todayAtGym,
} from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { ClaimLinkPanel } from "@/members/components/claim-link-panel";
import { NewMembershipFields } from "@/members/components/new-membership-fields";
import { StatusBadge } from "@/members/components/status-badge";
import { formatMobile, whatsAppLink } from "@/members/phone";
import { PaymentHistory } from "@/payments/components/payment-history";
import { standingLabels } from "@/payments/describe";
import { markAttendance } from "../actions/attendance";
import {
  changeDueDate,
  createClaimLink,
  deactivateMember,
  deleteMember,
  endFreeze,
  freezeMembership,
  reactivateMember,
  setMemberAccount,
  updateMember,
} from "../actions/members";
import { changeMemberRole } from "../actions/team";
import { useViewer, viewerCan, type Viewer } from "../auth/viewer";
import {
  getMemberDetail,
  listWaitingGuests,
  type MemberDetail,
} from "../data/members";
import { getMemberPayments, type MemberPayments } from "../data/payments";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { MemberFeeRow } from "./member-pricing";
import { NotFound } from "./not-found";

/** The Manage rows: one open at a time, apart from the Settings rows. */
const ROW_GROUP = "member-row";

export function MemberPage() {
  const { id = "" } = useParams();
  const viewer = useViewer();
  useTitle("Member");
  const state = useLoad(
    async () => {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const [detail, payments, guests] = await Promise.all([
        getMemberDetail(viewer, id),
        viewerCan(viewer, "payments.viewSheet") ? getMemberPayments(id) : null,
        // Suggestions for the account email: people who signed in and wait.
        viewerCan(viewer, "guests.link") ? listWaitingGuests() : [],
      ]);
      if (!detail) return null;
      return { detail, payments, guests };
    },
    [id, viewer.userId],
    "member",
  );

  return (
    <Loaded state={state}>
      {(loaded) =>
        loaded ? <MemberView viewer={viewer} {...loaded} /> : <NotFound />
      }
    </Loaded>
  );
}

type WaitingGuest = Awaited<ReturnType<typeof listWaitingGuests>>[number];

function MemberView({
  viewer,
  detail,
  payments,
  guests,
}: {
  viewer: Viewer;
  detail: MemberDetail;
  payments: MemberPayments | null;
  guests: WaitingGuest[];
}) {
  const { member, membership, status } = detail;
  const canEdit = viewerCan(viewer, "members.edit");
  const canEditMembership = viewerCan(viewer, "memberships.edit");
  const canLink = viewerCan(viewer, "guests.link");
  const canMark = viewerCan(viewer, "attendance.mark");
  const canRecord = viewerCan(viewer, "payments.record");
  const canChangeType = viewerCan(viewer, "roles.change");
  const canDelete = viewerCan(viewer, "members.delete");
  const today = todayAtGym();
  const inToday = detail.visits.some((visit) => visit.gymDate === today);
  const ledger = payments?.ledger ?? null;
  const owes = (ledger?.owedPaise ?? 0) > 0;
  // A removed member can pay too: that payment makes them a member again.
  const canPay = canRecord && (ledger !== null || !membership);
  const showMarkIn = canMark && status !== "inactive" && !inToday;
  const showInToday = canMark && inToday;
  const freeze = membership ? openFreeze(membership.freezes, today) : null;

  // Everything that changes the member, as rows of one list. Each row keeps
  // the check its form had before.
  const rows: { key: string; row: ReactNode }[] = [];
  if (canEdit) {
    rows.push({
      key: "details",
      row: (
        <Row
          title="Name and phone"
          detail={`${formatMobile(member.phone)} · ${reminderText(member)}`}
          group={ROW_GROUP}
        >
          <DetailsForm detail={detail} />
        </Row>
      ),
    });
  }
  if (canEditMembership && membership) {
    rows.push({
      key: "fee",
      row: <MemberFeeRow detail={detail} group={ROW_GROUP} />,
    });
  }
  if (canEditMembership && membership && payments) {
    rows.push({
      key: "due",
      row: (
        <Row
          title="Next due date"
          detail={
            payments.dueToMove ? formatDate(payments.dueToMove) : "Not set"
          }
          group={ROW_GROUP}
        >
          <DueDateForm detail={detail} dueOn={payments.dueToMove} />
        </Row>
      ),
    });
  }
  if (canEditMembership && membership) {
    rows.push({
      key: "freeze",
      row: (
        <Row
          title={freeze ? "End the freeze" : "Freeze membership"}
          detail={
            freeze
              ? freezeText(freeze, today)
              : "Pause their months while they're away"
          }
          group={ROW_GROUP}
        >
          <FreezeControls detail={detail} today={today} />
        </Row>
      ),
    });
  }
  if (canLink) {
    rows.push({
      key: "account",
      row: (
        <Row
          title="App account"
          detail={accountSummary(detail)}
          group={ROW_GROUP}
        >
          <AccountForm detail={detail} guests={guests} />
          {!member.profileId && member.isActive && (
            <div className="mt-6 border-t border-line pt-5">
              <h3 className="font-semibold tracking-tight">
                Or send a link on WhatsApp
              </h3>
              <p className="mt-1 text-sm text-muted">
                They tap it and sign in with any Google account.
                {detail.claimLink.state !== "none" &&
                  ` Last one: ${claimStatusText(detail.claimLink)}.`}
              </p>
              <div className="mt-4">
                <ClaimLinkPanel
                  memberId={member.id}
                  firstName={firstName(member.fullName)}
                  phone={member.phone}
                  gymName={gym.fullName}
                  hasOpenLink={detail.claimLink.state === "open"}
                  createClaimLink={createClaimLink}
                />
              </div>
            </div>
          )}
          {canChangeType && member.profileId && detail.accountRole && (
            <ActionForm
              action={changeMemberRole}
              submitLabel="Save"
              className="mt-6 max-w-lg space-y-4 border-t border-line pt-5"
            >
              <input type="hidden" name="memberId" value={member.id} />
              <Field
                label="What this account can open"
                hint="Leave on Member unless they work at the gym."
              >
                <select
                  name="role"
                  defaultValue={detail.accountRole}
                  className={inputClass}
                >
                  {memberAccountRoles.map((role) => (
                    <option key={role} value={role}>
                      {roleLabels[role]}
                    </option>
                  ))}
                </select>
              </Field>
            </ActionForm>
          )}
        </Row>
      ),
    });
  }
  if (!membership && canEdit) {
    rows.push({
      key: "rejoin",
      row: (
        <Row
          title="Rejoin without a payment"
          detail="Starts today; set their fee here"
          group={ROW_GROUP}
        >
          <ActionForm
            action={reactivateMember}
            submitLabel="Rejoin"
            className="max-w-lg space-y-4"
          >
            <input type="hidden" name="memberId" value={member.id} />
            <NewMembershipFields today={today} />
          </ActionForm>
        </Row>
      ),
    });
  }
  if ((canEdit || canDelete) && member.isActive) {
    rows.push({
      key: "inactive",
      row: (
        <Row
          title="Mark inactive"
          detail="Ends the membership. History is kept."
          group={ROW_GROUP}
        >
          <ActionForm
            action={deactivateMember}
            submitLabel="Mark inactive"
            success="Marked inactive."
            variant="outline-dark"
            className="max-w-lg [&_button]:w-full"
          >
            <input type="hidden" name="memberId" value={member.id} />
            <p className="text-sm">
              This ends {firstName(member.fullName)}&rsquo;s membership. It
              keeps their payments and visits, and they can rejoin later.
              {canDelete &&
                " To delete them for good, mark them inactive first."}
            </p>
          </ActionForm>
        </Row>
      ),
    });
  }
  if (canDelete && !member.isActive) {
    rows.push({
      key: "delete",
      row: (
        <Row
          title="Delete member"
          detail="Removes everything. Can't be undone."
          group={ROW_GROUP}
        >
          <DeleteMemberForm detail={detail} />
        </Row>
      ),
    });
  }

  return (
    <article className="space-y-4">
      <header className="page-header">
        <BackLink href="/app/members" label="Members" className="mb-1" />
        <h1 className="page-title break-words">{member.fullName}</h1>
      </header>

      <div className="max-w-3xl space-y-4">
        {/* Who they are and where they stand, at a glance. */}
        <section className="card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                <span className="font-mono text-ink">{member.memberCode}</span>
                <a
                  href={whatsAppLink(
                    member.phone,
                    `Hi ${firstName(member.fullName)}, `,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
                >
                  {formatMobile(member.phone)}
                </a>
              </p>
              {/* Staff who manage accounts see this in the App account row. */}
              {!canLink && (
                <p className="mt-1 truncate text-sm text-muted">
                  {detail.accountEmail ??
                    (member.profileId
                      ? "App account linked"
                      : member.pendingEmail
                        ? `Waiting for ${member.pendingEmail}`
                        : "No app account yet")}
                </p>
              )}
            </div>
            {/* Active is the norm, so only other states get a badge. */}
            {status !== "active" && <StatusBadge status={status} />}
          </div>

          <dl
            className={`mt-5 grid gap-2 ${payments ? "grid-cols-2" : "grid-cols-1"}`}
          >
            {payments && (
              <Stat
                label={owes ? "Owes" : "Payments"}
                value={
                  owes
                    ? formatPaise(ledger!.owedPaise)
                    : ledger
                      ? standingLabels[ledger.standing]
                      : "Nothing due"
                }
                note={
                  owes && ledger!.nextUnpaid
                    ? ledger!.nextUnpaid.dueOn === today
                      ? "Due today"
                      : `Since ${dayText(ledger!.nextUnpaid.dueOn, today)}`
                    : ledger?.nextUnpaid
                      ? `Next due ${dayText(ledger.nextUnpaid.dueOn, today)}`
                      : status === "frozen"
                        ? "On hold"
                        : undefined
                }
              />
            )}
            <Stat
              label={payments && membership ? "Fee" : "Membership"}
              value={
                !membership
                  ? "Ended"
                  : membership.feePaise === null
                    ? (membership.planName ?? "Current")
                    : membership.feePaise === 0
                      ? "Free"
                      : formatPaise(membership.feePaise)
              }
              note={
                membership
                  ? membership.feePaise
                    ? "A month"
                    : `Since ${dayText(membership.startsOn, today)}`
                  : undefined
              }
            />
          </dl>

          {membership?.activeFreeze && (
            <p className="mt-3 callout text-sm">
              Frozen from {formatDate(membership.activeFreeze.startsOn)}
              {membership.activeFreeze.endsOn
                ? ` to ${formatDate(membership.activeFreeze.endsOn)}`
                : " →"}
            </p>
          )}
          {(ledger?.creditMonths ?? 0) > 0 && (
            <p className="mt-3 callout text-sm">
              {ledger!.creditMonths}{" "}
              {ledger!.creditMonths === 1 ? "month" : "months"} paid, starting
              when the freeze ends
            </p>
          )}

          {(canPay || showMarkIn || showInToday) && (
            <div className="mt-4 flex gap-2">
              {canPay && (
                <Link
                  href={`/app/members/${member.id}/pay`}
                  className="btn-dark flex-1 px-4 whitespace-nowrap sm:flex-none"
                >
                  {membership ? "Record payment" : "Rejoin with a payment"}
                </Link>
              )}
              {showMarkIn && (
                <ActionForm
                  action={markAttendance}
                  submitLabel="Mark in today"
                  pendingLabel="Marking…"
                  variant="outline-dark"
                  className="flex-1 sm:flex-none [&_button]:w-full [&_button]:px-4 [&_button]:whitespace-nowrap [&>div]:mt-0"
                >
                  <input type="hidden" name="memberId" value={member.id} />
                </ActionForm>
              )}
              {showInToday && (
                <p className="flex min-h-12 flex-1 items-center justify-center gap-2 text-sm text-muted sm:flex-none sm:px-4">
                  <NavIconSvg icon="check" className="size-5" />
                  In today
                </p>
              )}
            </div>
          )}
        </section>

        {payments && (
          <RecentPayments
            earlier={detail.earlier.payments}
            history={payments.history}
            canVoid={viewerCan(viewer, "payments.void")}
            today={today}
          />
        )}

        {rows.length > 0 && (
          <section aria-labelledby="manage-title">
            <h2 id="manage-title" className="px-1 section-title">
              Manage
            </h2>
            <ul className="mt-3 list-card">
              {rows.map(({ key, row }) => (
                <li key={key} className="list-row">
                  {row}
                </li>
              ))}
            </ul>
          </section>
        )}

        <VisitCharts
          visits={detail.visits.map((visit) => visit.gymDate)}
          today={today}
          footnote={
            detail.earlier.visits
              ? `Earlier years: ${detail.earlier.visits.count.toLocaleString("en-IN")} ${detail.earlier.visits.count === 1 ? "visit" : "visits"}${detail.earlier.visits.lastOn ? `, last on ${formatDate(detail.earlier.visits.lastOn)}` : ""}`
              : undefined
          }
        />

        {detail.pastMemberships.length > 0 && (
          <Disclosure
            title="Past memberships"
            summary={`${detail.pastMemberships.length} earlier`}
            icon="clock"
          >
            <ul className="space-y-1 text-sm">
              {detail.pastMemberships.map((past) => (
                <li key={past.id}>
                  {formatDate(past.startsOn)} to {formatDate(past.endedOn!)}
                  {past.planName && (
                    <span className="text-muted"> · {past.planName}</span>
                  )}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </div>
    </article>
  );
}

/** The latest three payments, with the rest a tap away. */
function RecentPayments({
  earlier,
  history,
  canVoid,
  today,
}: {
  earlier: MemberDetail["earlier"]["payments"];
  history: MemberPayments["history"];
  canVoid: boolean;
  today: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? history : history.slice(0, 3);
  return (
    // The list sits flat in a hairline frame, not a card in a card.
    <section
      aria-label="Payments"
      className="card p-5 sm:p-6 [&_.list-card]:rounded-tile [&_.list-card]:shadow-none [&_.list-card]:ring-1 [&_.list-card]:ring-line"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 className="card-title">
          <NavIconSvg icon="payments" className="size-5" />
          Payments
        </h2>
        {history.length > 3 && (
          <button
            type="button"
            onClick={() => setAll((value) => !value)}
            className="min-h-11 text-sm font-medium text-muted underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink"
          >
            {all ? "Show fewer" : `See all ${history.length}`}
          </button>
        )}
      </div>
      <div className="mt-4">
        <PaymentHistory history={shown} canVoid={canVoid} today={today} />
      </div>
      {earlier && (
        <p className="mt-4 text-sm text-muted">
          Earlier years: {formatPaise(earlier.paidPaise)} over {earlier.count}{" "}
          {earlier.count === 1 ? "payment" : "payments"}
        </p>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div className="min-w-0 rounded-tile bg-canvas p-3">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tracking-tight break-words tabular-nums">
        {value}
      </dd>
      {note && <dd className="text-xs text-muted">{note}</dd>}
    </div>
  );
}

function DueDateForm({
  detail,
  dueOn,
}: {
  detail: MemberDetail;
  dueOn: string | null;
}) {
  return (
    <ActionForm
      action={changeDueDate}
      submitLabel="Save"
      className="max-w-lg space-y-4"
    >
      <input type="hidden" name="memberId" value={detail.member.id} />
      <input type="hidden" name="membershipId" value={detail.membership!.id} />
      <Field label="Next due" hint="Later months follow this day.">
        <input
          name="dueOn"
          type="date"
          required
          defaultValue={dueOn ?? undefined}
          className={inputClass}
        />
      </Field>
    </ActionForm>
  );
}

function DetailsForm({ detail }: { detail: MemberDetail }) {
  const { member } = detail;
  return (
    <ActionForm
      action={updateMember}
      submitLabel="Save"
      success="Saved."
      className="max-w-lg space-y-4"
    >
      <input type="hidden" name="memberId" value={member.id} />
      <Field label="Full name">
        <input
          name="fullName"
          required
          maxLength={120}
          defaultValue={member.fullName}
          className={inputClass}
        />
      </Field>
      <Field label="Mobile number">
        <input
          name="phone"
          type="tel"
          required
          defaultValue={member.phone}
          className={inputClass}
        />
      </Field>
      <Checkbox
        name="reminderConsent"
        label="Agreed to WhatsApp payment reminders"
        defaultChecked={member.reminderConsentAt !== null}
      />
      <Checkbox
        name="remindersMuted"
        label="Pause reminders for now"
        defaultChecked={member.remindersMuted}
      />
    </ActionForm>
  );
}

function DeleteMemberForm({ detail }: { detail: MemberDetail }) {
  const { member } = detail;
  return (
    <ActionForm
      action={deleteMember}
      submitLabel="Delete forever"
      pendingLabel="Deleting…"
      className="max-w-lg space-y-4"
    >
      <p className="text-sm">
        This removes {member.fullName}, their memberships, payments, visits and
        reminders, and their entries in the audit log. It can&rsquo;t be undone.
        The audit log keeps one line saying you deleted{" "}
        <span className="font-mono">{member.memberCode}</span>.
      </p>
      <input type="hidden" name="memberId" value={member.id} />
      <Field label={`Type ${member.memberCode} to confirm`}>
        <input
          name="confirmCode"
          required
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
          className={`${inputClass} font-mono`}
        />
      </Field>
    </ActionForm>
  );
}

type Membership = NonNullable<MemberDetail["membership"]>;

/** A freeze that holds now or is still to come; ending it is the next step. */
function openFreeze(
  freezes: Membership["freezes"],
  today: string,
): Membership["freezes"][number] | null {
  return (
    freezes.find(
      (freeze) => freeze.endsOn === null || freeze.endsOn >= today,
    ) ?? null
  );
}

function FreezeControls({
  detail,
  today,
}: {
  detail: MemberDetail;
  today: string;
}) {
  const membership = detail.membership!;
  const open = openFreeze(membership.freezes, today);

  const history = membership.freezes.length > 0 && (
    <History title="Freezes">
      {membership.freezes.map((freeze) => (
        <li key={freeze.id}>
          {formatDate(freeze.startsOn)} to{" "}
          {freeze.endsOn ? formatDate(freeze.endsOn) : "no end date"}
          {freeze.note && <span className="text-muted"> · {freeze.note}</span>}
        </li>
      ))}
    </History>
  );

  if (open) {
    return (
      <>
        <ActionForm
          action={endFreeze}
          submitLabel="End freeze"
          success="Freeze ended."
          className="max-w-lg space-y-4"
        >
          <input type="hidden" name="memberId" value={detail.member.id} />
          <input type="hidden" name="freezeId" value={open.id} />
          <Field label="Last frozen day">
            <input
              name="endsOn"
              type="date"
              required
              defaultValue={today}
              className={inputClass}
            />
          </Field>
        </ActionForm>
        {history}
      </>
    );
  }

  return (
    <>
      <ActionForm
        action={freezeMembership}
        submitLabel="Freeze"
        success="Frozen."
        className="max-w-lg space-y-4"
      >
        <input type="hidden" name="memberId" value={detail.member.id} />
        <input type="hidden" name="membershipId" value={membership.id} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From">
            <input
              name="startsOn"
              type="date"
              required
              defaultValue={today}
              className={inputClass}
            />
          </Field>
          <Field label="Until (optional)">
            <input name="endsOn" type="date" className={inputClass} />
          </Field>
        </div>
        <Field label="Reason (optional)">
          <input
            name="note"
            maxLength={200}
            placeholder="e.g. travelling, injury"
            className={inputClass}
          />
        </Field>
      </ActionForm>
      {history}
    </>
  );
}

/**
 * Which Google account the member signs in with, and a way to change it.
 * People who signed in and wait in Guests come first: one tap links them.
 * Any other email is kept, and links on that person's first Google sign-in.
 * The account it replaces goes back to Guests, ready to be given to someone
 * else.
 */
function AccountForm({
  detail,
  guests,
}: {
  detail: MemberDetail;
  guests: WaitingGuest[];
}) {
  const { member } = detail;
  const current = member.profileId
    ? (detail.accountEmail ?? "")
    : (member.pendingEmail ?? "");
  const has = !!member.profileId || !!member.pendingEmail;
  const suggestions = guests.filter((guest) => guest.email);
  const listId = `guest-emails-${member.id}`;
  const waiting = !has && suggestions.length > 0;
  // Linking a waiting guest hides the list it was tapped in; its message
  // stays here instead.
  const [linked, setLinked] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      {linked && (
        <p role="status" className="callout">
          {linked}
        </p>
      )}
      {waiting && (
        <div>
          <h3 className="text-sm font-medium text-muted">
            Signed in and waiting
          </h3>
          <ul className="mt-2 divide-y divide-line overflow-hidden rounded-tile ring-1 ring-line">
            {suggestions.slice(0, 5).map((guest) => (
              <li key={guest.id} className="px-4 py-3">
                {/* Name, then the button; an error drops under both, and
                    the success line shows above the list instead. */}
                <ActionForm
                  action={setMemberAccount}
                  submitLabel="Link"
                  pendingLabel="Linking…"
                  variant="outline-dark"
                  onSaved={(data) => setLinked(messageOf(data))}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 [&_[role=alert]]:col-span-2 [&_[role=status]]:hidden [&_button]:px-4 [&>div]:contents"
                >
                  <input type="hidden" name="memberId" value={member.id} />
                  <input type="hidden" name="email" value={guest.email!} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {guest.fullName || guest.email}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      {guest.email}
                    </span>
                  </span>
                </ActionForm>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ActionForm
        action={setMemberAccount}
        submitLabel={has ? "Change account" : "Link account"}
        variant={has ? "outline-dark" : "dark"}
        className="max-w-lg"
      >
        <input type="hidden" name="memberId" value={member.id} />
        <Field
          label={
            has
              ? "Google email"
              : waiting
                ? "Or type their Gmail"
                : "Their Gmail"
          }
          hint={
            member.profileId
              ? undefined
              : "They're linked the first time they sign in with it."
          }
        >
          <input
            // Remount when the saved account changes, so the box shows it.
            key={current}
            name="email"
            type="email"
            inputMode="email"
            required
            maxLength={254}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="name@gmail.com"
            defaultValue={current}
            list={suggestions.length ? listId : undefined}
            className={inputClass}
          />
        </Field>
        {suggestions.length > 0 && (
          <datalist id={listId}>
            {suggestions.map((guest) => (
              <option key={guest.id} value={guest.email!}>
                {guest.fullName || guest.email}
              </option>
            ))}
          </datalist>
        )}
      </ActionForm>

      {has && (
        <ActionForm
          action={setMemberAccount}
          submitLabel="Remove account"
          pendingLabel="Removing…"
          variant="outline-dark"
          className="max-w-lg border-t border-line pt-4"
        >
          <input type="hidden" name="memberId" value={member.id} />
          <input type="hidden" name="email" value="" />
          <p className="text-sm text-muted">
            {member.profileId
              ? "They stop seeing this membership in the app. Their account goes back to Guests."
              : "Stop waiting for this email."}
          </p>
        </ActionForm>
      )}
    </div>
  );
}

function accountSummary(detail: MemberDetail): string {
  const { member } = detail;
  if (member.profileId) {
    const email = detail.accountEmail ?? "Linked";
    // Only an account that isn't a plain member's says what it is.
    return detail.accountRole && detail.accountRole !== "member"
      ? `${roleLabels[detail.accountRole]} · ${email}`
      : email;
  }
  if (member.pendingEmail) return `Waiting for ${member.pendingEmail}`;
  return detail.claimLink.state === "open"
    ? `Not linked · ${claimStatusText(detail.claimLink)}`
    : "Not linked";
}

function claimStatusText(claim: MemberDetail["claimLink"]): string {
  switch (claim.state) {
    case "open":
      return `link works until ${formatDateTime(claim.expiresAt!)}`;
    case "expired":
      return "last link expired";
    case "revoked":
      return "last link was replaced";
    case "used":
      return "claimed";
    default:
      return "—";
  }
}

/** "reminders on", "reminders paused" or "reminders off". */
function reminderText(member: MemberDetail["member"]): string {
  if (member.reminderConsentAt === null) return "reminders off";
  return member.remindersMuted ? "reminders paused" : "reminders on";
}

/** "Frozen since 9 Nov · until 9 Dec", or "Starts 9 Dec" for a later one. */
function freezeText(
  freeze: Membership["freezes"][number],
  today: string,
): string {
  const from =
    freeze.startsOn <= today
      ? `Frozen since ${dayText(freeze.startsOn, today)}`
      : `Starts ${dayText(freeze.startsOn, today)}`;
  return freeze.endsOn
    ? `${from} · until ${dayText(freeze.endsOn, today)}`
    : from;
}

/** "9 Oct" this year, "2 Mar 2027" in any other: never "2 Mar 27". */
function dayText(date: string, today: string): string {
  return date.slice(0, 4) === today.slice(0, 4)
    ? formatShortDate(date, today)
    : formatDate(date);
}

function firstName(fullName: string): string {
  return fullName.split(/\s+/)[0] ?? fullName;
}

function History({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6 border-t border-line pt-5">
      <h3 className="text-sm font-medium text-muted">{title}</h3>
      <ul className="mt-2 space-y-1 text-sm">{children}</ul>
    </div>
  );
}
