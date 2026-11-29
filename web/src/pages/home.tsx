// Mirrors src/app/app/page.tsx and src/members/components/member-home.tsx.
import { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/link";
import { batchAt, visitBatch } from "@/attendance/batches";
import { TodayCard } from "@/attendance/components/today-card";
import { VisitCharts } from "@/attendance/components/visit-charts";
import { isStaff } from "@/auth/permissions";
import {
  AccountSwitchedOff,
  WaitingForGym,
} from "@/auth/components/waiting-screens";
import { Notices } from "@/bulletin/components/gym-controls";
import { CrowdCard } from "@/bulletin/components/crowd-card";
import { MemberBulletin } from "@/bulletin/components/member-bulletin";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { Disclosure } from "@/components/ui/disclosure";
import { LinkRow } from "@/components/ui/link-row";
import { SegmentBar, iconButton, type Segment } from "@/components/ui/viz";
import { formatShortDate, formatTime, todayAtGym } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { MemberCard } from "@/members/components/member-card";
import { PushToggle } from "@/notifications/components/push-toggle";
import { MoneyCards, shortMonth } from "@/payments/components/money-cards";
import { PaymentHistory } from "@/payments/components/payment-history";
import { useViewer, viewerCan, type Viewer } from "../auth/viewer";
import {
  getBatches,
  getOwnAttendance,
  getTodayControls,
  listVisitsOn,
} from "../data/attendance";
import {
  getOwnMembership,
  listMembers,
  listWaitingGuests,
  type MemberSummary,
} from "../data/members";
import { getCollected, getMemberPayments } from "../data/payments";
import { getMemberPricing, getPaySettings } from "../data/prices";
import { getOwnClaim, listPendingClaims } from "../data/self-pay";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { env } from "../lib/env";
import { SelfPayCard } from "./self-pay";

export function HomePage() {
  const viewer = useViewer();
  useTitle("Home");

  if (!viewer.isActive) return <AccountSwitchedOff />;
  if (viewer.role === "guest") return <WaitingForGym email={viewer.email} />;
  if (isStaff(viewer.role)) return <StaffHome viewer={viewer} />;
  return <MemberHome viewer={viewer} />;
}

function StaffHome({ viewer }: { viewer: Viewer }) {
  const canManage = viewerCan(viewer, "guests.link");
  const seesFees = viewerCan(viewer, "payments.viewSheet");
  const canPublish = viewerCan(viewer, "bulletin.publish");
  const canConfirm = viewerCan(viewer, "payments.record");
  const today = todayAtGym();
  const thisMonth = today.slice(0, 7);

  const state = useLoad(
    async () => {
      const [
        members,
        guests,
        visits,
        batches,
        collectedPaise,
        controls,
        claims,
      ] = await Promise.all([
        listMembers(viewer),
        canManage ? listWaitingGuests() : Promise.resolve([]),
        listVisitsOn(today),
        getBatches(),
        seesFees ? getCollected(`${thisMonth}-01`, today) : Promise.resolve(0),
        canPublish ? getTodayControls() : Promise.resolve(null),
        canConfirm ? listPendingClaims() : Promise.resolve([]),
      ]);
      return {
        members,
        guests,
        visits,
        batches,
        collectedPaise,
        controls,
        claims,
      };
    },
    [viewer.userId, viewer.role],
    "staff-home",
  );

  const firstName = (viewer.fullName || "").trim().split(/\s+/)[0];

  return (
    <section>
      <header className="page-header">
        <p className="text-sm text-muted">{todayLong()}</p>
        <h1 className="mt-0.5 page-title">
          {greeting()}
          {firstName ? `, ${firstName}` : ""}
        </h1>
      </header>
      <Loaded state={state}>
        {({
          members,
          guests,
          visits,
          batches,
          collectedPaise,
          controls,
          claims,
        }) => {
          const count = (keep: (member: MemberSummary) => boolean) =>
            members.filter(keep).length;
          const current = count((member) => member.status !== "inactive");
          const morning = visits.filter(
            (visit) => visitBatch(visit.checkedInAt, batches) === "morning",
          ).length;
          const evening = visits.filter(
            (visit) => visitBatch(visit.checkedInAt, batches) === "evening",
          ).length;
          const quiet = count((member) => member.goneQuiet);
          // Dues count only for members being billed now: not inactive,
          // frozen or free ones (owner's decision of 2026-11-28).
          const billed = members.filter((member) => member.status === "active");
          const overdue = billed.filter(
            (member) => member.standing === "overdue",
          ).length;

          // What's waiting on the owner or manager, first thing on Home.
          const needs = [
            claims.length > 0 && {
              href: "/app/payments",
              title: `${claims.length} UPI ${claims.length === 1 ? "payment" : "payments"} to confirm`,
              detail: "Check the money came in, then confirm",
            },
            canManage &&
              guests.length > 0 && {
                href: "/app/guests",
                title: `${guests.length} waiting to be linked`,
                detail: "Signed in, not linked to a member yet",
              },
            seesFees &&
              overdue > 0 && {
                href: "/app/members?filter=overdue",
                title: `${overdue} overdue`,
                detail: "Past their due date",
              },
            canManage &&
              quiet > 0 && {
                href: "/app/members?filter=quiet",
                title: `${quiet} gone quiet`,
                detail: "No visit or payment for a while",
              },
          ].filter((row) => row !== false);

          return (
            <div className="mt-2 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {needs.length > 0 && (
                <section aria-labelledby="needs-you" className="col-span-2">
                  <h2 id="needs-you" className="section-title">
                    Needs you
                  </h2>
                  <ul className="mt-3 list-card">
                    {needs.map((row) => (
                      <LinkRow key={row.href} {...row} />
                    ))}
                  </ul>
                </section>
              )}
              <TodayCard
                className="col-span-2"
                inToday={visits.length}
                current={current}
                morning={morning}
                evening={evening}
                batches={batches}
                openNow={batchAt(new Date(), batches)}
                href="/app/attendance"
              />
              {seesFees && (
                <MoneyCards
                  monthLabel={shortMonth(thisMonth)}
                  showOverdue={false}
                  figures={{
                    outstandingPaise: billed.reduce(
                      (sum, member) => sum + member.owedPaise,
                      0,
                    ),
                    owing: billed.filter((member) => member.owedPaise > 0)
                      .length,
                    overdue,
                    collectedPaise,
                  }}
                />
              )}
              <MembersCard
                members={members}
                current={current}
                seesFees={seesFees}
                canAdd={viewerCan(viewer, "members.edit")}
              />
              <CrowdCard className="col-span-2" />
              {controls && (
                <Notices
                  controls={controls}
                  className="col-span-2 self-start"
                />
              )}
            </div>
          );
        }}
      </Loaded>
    </section>
  );
}

const freeFill = "bg-white ring-1 ring-inset ring-ink/25";
const hatch =
  "bg-[repeating-linear-gradient(-45deg,var(--color-ink)_0_2px,rgb(12_12_13/0.25)_2px_4px)]";

function MembersCard({
  members,
  current,
  seesFees,
  canAdd,
}: {
  members: MemberSummary[];
  current: number;
  seesFees: boolean;
  canAdd: boolean;
}) {
  const count = (keep: (member: MemberSummary) => boolean) =>
    members.filter(keep).length;
  const active = (standing: string) =>
    count(
      (member) => member.status === "active" && member.standing === standing,
    );
  const frozen = count((member) => member.status === "frozen");
  const free = count((member) => member.status === "free");
  const segments: Segment[] = seesFees
    ? [
        {
          key: "paid",
          label: "Paid up",
          value: active("paid"),
          fill: "bg-ink",
        },
        {
          key: "due",
          label: "Due soon",
          value: active("due"),
          fill: "bg-ink/45",
        },
        {
          key: "overdue",
          label: "Overdue",
          value: active("overdue"),
          fill: hatch,
        },
        { key: "frozen", label: "Frozen", value: frozen, fill: "bg-ink/15" },
        { key: "free", label: "Free", value: free, fill: freeFill },
      ]
    : [
        {
          key: "active",
          label: "Active",
          value: count((member) => member.status === "active"),
          fill: "bg-ink",
        },
        { key: "frozen", label: "Frozen", value: frozen, fill: "bg-ink/15" },
        { key: "free", label: "Free", value: free, fill: freeFill },
      ];

  // The whole card opens Members (the title's link is stretched over it);
  // only the Add button sits above it.
  return (
    <section
      aria-label="Members"
      className="group relative col-span-2 flex flex-col card p-5 transition-shadow hover:shadow-float sm:p-6"
    >
      <div className="flex items-center justify-between gap-3">
        <h2>
          <Link
            href="/app/members"
            className="card-title after:absolute after:inset-0 after:rounded-card after:content-['']"
          >
            <NavIconSvg icon="members" className="size-5" />
            Members
            <NavIconSvg
              icon="arrow"
              className="size-4 text-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            />
          </Link>
        </h2>
        {canAdd && (
          <Link
            href="/app/members/new"
            aria-label="Add member"
            title="Add member"
            className={`${iconButton} relative z-10 bg-canvas text-ink hover:bg-ink hover:text-white`}
          >
            <NavIconSvg icon="plus" className="size-5" />
          </Link>
        )}
      </div>
      <p className="mt-3 text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl">
        {current}
      </p>
      <div className="mt-auto pt-5">
        <SegmentBar segments={segments} />
      </div>
    </section>
  );
}

const gymZone = "Asia/Kolkata";

function todayLong(): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: gymZone,
  }).format(new Date());
}

function greeting(): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: gymZone,
    }).format(new Date()),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

// ---- Member home -------------------------------------------------------------

function MemberHome({ viewer }: { viewer: Viewer }) {
  const today = todayAtGym();
  const state = useLoad(
    async () => {
      const membership = await getOwnMembership(viewer);
      if (!membership) return null;
      const [payments, attendance, pricing, paySettings, claim] =
        await Promise.all([
          getMemberPayments(membership.memberId),
          getOwnAttendance(membership.memberId),
          getMemberPricing(membership.memberId),
          getPaySettings(),
          getOwnClaim(membership.memberId),
        ]);
      return { membership, payments, attendance, pricing, paySettings, claim };
    },
    [viewer.userId],
    "member-home",
  );

  const firstName = (viewer.fullName || "").trim().split(/\s+/)[0];
  const membership = state.status === "ready" ? state.data?.membership : null;

  // The header shows at once, while the rest loads.
  return (
    <section className="mx-auto max-w-5xl">
      <header className="page-header flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted">Your membership</p>
          <h1 className="mt-0.5 page-title">
            Hi{firstName ? `, ${firstName}` : ""}
          </h1>
        </div>
        <NotificationBell
          feeRemindersOff={
            !!membership &&
            !membership.remindersAllowed &&
            membership.status !== "free" &&
            membership.status !== "inactive"
          }
        />
      </header>

      <Loaded state={state}>
        {(loaded) => {
          if (!loaded) {
            return (
              <div className="mt-2 max-w-prose space-y-4">
                <p className="card p-5 text-muted">
                  We couldn&apos;t find your member record. Ask at the front
                  desk.
                </p>
                {/* The gym's crowd and notices still apply to them. */}
                <CrowdCard />
                <MemberBulletin />
              </div>
            );
          }
          const {
            membership,
            payments,
            attendance,
            pricing,
            paySettings,
            claim,
          } = loaded;
          const owedPaise = payments.ledger?.owedPaise ?? 0;
          const lastPayment = payments.history.find((entry) => !entry.void);
          // Owing, or a UPI payment waiting on the desk: the pay card goes
          // straight under the member card. Otherwise it's "Pay ahead",
          // lower down.
          const needsPay = owedPaise > 0 || claim !== null;
          const payCard = (
            <SelfPayCard
              status={membership.status}
              ledger={payments.ledger}
              memberCode={membership.memberCode}
              prices={pricing?.prices ?? []}
              upi={
                paySettings.upiId
                  ? {
                      id: paySettings.upiId,
                      name: paySettings.upiName ?? "",
                    }
                  : null
              }
              claim={claim}
            />
          );

          // On a phone the columns stack, so this order is the page's order.
          return (
            <div className="mt-2 grid gap-4 split:grid-cols-2 split:items-start split:gap-6">
              <div className="min-w-0 space-y-4">
                <MemberCard
                  fullName={membership.fullName}
                  memberCode={membership.memberCode}
                  status={membership.status}
                  startsOn={membership.startsOn}
                  feePaise={membership.feePaise}
                  nextDue={membership.nextDue}
                  owedPaise={owedPaise}
                />
                {needsPay && payCard}
                <CheckInTile checkedInAt={attendance.today} />
                <CrowdCard />
                <MemberBulletin />
              </div>

              <div className="min-w-0 space-y-4">
                <VisitCharts
                  visits={attendance.visits.map((visit) => visit.gymDate)}
                  today={today}
                />
                {!needsPay && payCard}
                <Disclosure
                  title="Payments"
                  summary={
                    lastPayment
                      ? `Last ${formatPaise(lastPayment.amountPaise)} · ${formatShortDate(lastPayment.paidOn, today)}`
                      : "None yet"
                  }
                  icon="payments"
                >
                  <PaymentHistory
                    history={payments.history}
                    canVoid={false}
                    today={today}
                    compact
                  />
                </Disclosure>
              </div>
            </div>
          );
        }}
      </Loaded>
    </section>
  );
}

function CheckInTile({ checkedInAt }: { checkedInAt: Date | null }) {
  if (checkedInAt) {
    return (
      <p className="flex items-center gap-3 card p-5 sm:p-6">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-canvas">
          <NavIconSvg icon="check" className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold tracking-tight">In today</span>
          <span className="block text-sm text-muted">
            Checked in at {formatTime(checkedInAt)}
          </span>
        </span>
      </p>
    );
  }
  return (
    <Link
      href="/app/check-in"
      className="flex items-center gap-3 card p-5 transition-colors hover:bg-canvas/40 sm:p-6"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-canvas">
        <NavIconSvg icon="qr" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold tracking-tight">
          Not in yet today
        </span>
        <span className="block text-sm text-muted">Scan the desk code</span>
      </span>
      <span className="btn-dark min-h-10 px-4">Check in</span>
    </Link>
  );
}

/**
 * A bell at the top of the member's Home: opens a small panel to turn
 * notifications (notices from the gym and fee reminders) on or off for this
 * phone.
 */
function NotificationBell({
  feeRemindersOff = false,
}: {
  /** The gym hasn't been told this member agrees to fee reminders. */
  feeRemindersOff?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // A tap outside or Escape closes the panel.
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) =>
      event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!env.vapidPublicKey) return null;

  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-label="Notifications"
        aria-expanded={open}
        aria-controls="notification-panel"
        title="Notifications"
        onClick={() => setOpen((was) => !was)}
        className={`${iconButton} ${open ? "bg-ink text-white" : "bg-white shadow-card hover:bg-canvas"}`}
      >
        <NavIconSvg icon="reminders" className="size-5" />
      </button>
      {open && (
        <div
          id="notification-panel"
          className="absolute top-full right-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] card p-4 shadow-float"
        >
          <PushToggle vapidPublicKey={env.vapidPublicKey} compact />
          <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
            Notices from the gym
            {feeRemindersOff
              ? ". Fee reminders are off; ask at the front desk to turn them on."
              : " and fee reminders."}
          </p>
        </div>
      )}
    </div>
  );
}
