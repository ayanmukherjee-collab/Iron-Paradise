// Mirrors src/app/app/attendance/page.tsx.
import { useState } from "react";
import { Form, useSearchParams } from "react-router";
import Link from "@/components/ui/link";
import { batchAt, visitBatch } from "@/attendance/batches";
import { TodayCard } from "@/attendance/components/today-card";
import { NavIconSvg } from "@/components/nav/nav-icons";
import { ActionForm, messageOf } from "@/components/ui/action-form";
import { inputBase } from "@/components/ui/field";
import { LinkRow } from "@/components/ui/link-row";
import { Bar } from "@/components/ui/skeleton";
import { Columns } from "@/components/ui/viz";
import {
  formatMonth,
  formatShortDate,
  formatTime,
  todayAtGym,
} from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import { joinParts } from "@/payments/components/money-words";
import { markAttendance } from "../actions/attendance";
import { useViewer, viewerCan, type Viewer } from "../auth/viewer";
import {
  daysInMonth,
  getBatches,
  getMonthSummary,
  isMonthKey,
  listVisitsOn,
  shiftMonthKey,
  type Visit,
} from "../data/attendance";
import type { Batches } from "@/attendance/batches";
import { listMembers, type MemberSummary } from "../data/members";
import { Loaded, useLoad, useTitle } from "../data/use-load";

/** How many of today's check-ins show before "Show all". */
const latestCount = 5;

const stepClass =
  "flex size-11 items-center justify-center rounded-control bg-white text-ink ring-1 ring-line transition-colors hover:bg-ink hover:text-white";

function matches(member: MemberSummary, query: string): boolean {
  const needle = query.toLowerCase();
  const digits = query.replace(/\D/g, "");
  return (
    member.fullName.toLowerCase().includes(needle) ||
    member.memberCode.toLowerCase().includes(needle) ||
    (digits.length >= 3 && member.phone.includes(digits))
  );
}

export function AttendancePage() {
  const viewer = useViewer();
  useTitle("Attendance");
  const [params] = useSearchParams();
  const today = todayAtGym();
  const thisMonth = today.slice(0, 7);
  const wanted = params.get("month");
  const month = isMonthKey(wanted) && wanted <= thisMonth ? wanted : thisMonth;

  // Today's side of the page. The month loads on its own (MonthCard), so
  // stepping through months never blanks the rest.
  const state = useLoad(
    async () => {
      const [visits, everyone, batches] = await Promise.all([
        listVisitsOn(today),
        listMembers(viewer),
        getBatches(),
      ]);
      return { visits, everyone, batches };
    },
    [viewer.userId, today],
    "attendance",
  );

  return (
    <section>
      <header className="page-header flex items-center justify-between gap-3">
        <h1 className="page-title">Attendance</h1>
        {viewerCan(viewer, "desk.manage") && (
          <Link
            href="/app/attendance/setup"
            className="btn-chip min-h-11 shrink-0 gap-1.5 px-4"
          >
            <NavIconSvg icon="qr" className="size-5" />
            Check-in QR
          </Link>
        )}
      </header>

      <div className="max-w-3xl space-y-6">
        <Loaded state={state}>
          {(data) => <AttendanceView {...data} viewer={viewer} />}
        </Loaded>
        <MonthCard month={month} thisMonth={thisMonth} today={today} />
      </div>
    </section>
  );
}

function AttendanceView({
  visits,
  everyone,
  batches,
  viewer,
}: {
  visits: Visit[];
  everyone: MemberSummary[];
  batches: Batches;
  viewer: Viewer;
}) {
  const [params, setParams] = useSearchParams();
  const canMark = viewerCan(viewer, "attendance.mark");
  const seesFees = viewerCan(viewer, "payments.viewSheet");
  // The results follow the box as it's typed in; the address keeps a copy
  // (and the month), so nothing reloads.
  const [text, setText] = useState(() => (params.get("q") ?? "").slice(0, 60));
  const [marked, setMarked] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const query = text.trim().slice(0, 60);
  const search = (value: string) => {
    setText(value);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value.trim()) next.set("q", value.trim());
        else next.delete("q");
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const byId = new Map(everyone.map((member) => [member.id, member]));
  const inToday = new Set(visits.map((visit) => visit.memberId));
  const visitAt = new Map(
    visits.map((visit) => [visit.memberId, visit.checkedInAt]),
  );
  const found = query
    ? everyone.filter((member) => matches(member, query))
    : [];
  const candidates = found
    .filter((member) => member.status !== "inactive" && !inToday.has(member.id))
    .slice(0, 8);
  const alreadyIn = found
    .filter((member) => inToday.has(member.id))
    .slice(0, 3);
  const inactive = found
    .filter((member) => member.status === "inactive" && !inToday.has(member.id))
    .slice(0, 3);
  const nothingFound =
    query !== "" &&
    candidates.length + alreadyIn.length + inactive.length === 0;

  const withBatch = visits.map((visit) => ({
    ...visit,
    batch: visitBatch(visit.checkedInAt, batches),
  }));
  const morning = withBatch.filter((visit) => visit.batch === "morning").length;
  const evening = withBatch.filter((visit) => visit.batch === "evening").length;
  const openNow = batchAt(new Date(), batches);
  const listed = showAll ? withBatch : withBatch.slice(0, latestCount);

  const current = everyone.filter(
    (member) => member.status !== "inactive",
  ).length;

  return (
    <>
      <TodayCard
        inToday={visits.length}
        current={current}
        morning={morning}
        evening={evening}
        batches={batches}
        openNow={openNow}
      />

      {canMark && (
        <section aria-labelledby="mark-in">
          <h2 id="mark-in" className="px-1 section-title">
            Mark someone in
          </h2>
          <p className="mt-1 px-1 text-sm text-muted">
            For members who can&apos;t scan the QR.
          </p>
          <div className="mt-3 card p-4 sm:p-5 [&_.list-card]:rounded-tile [&_.list-card]:shadow-none [&_.list-card]:ring-1 [&_.list-card]:ring-line">
            <Form
              className="relative"
              role="search"
              onSubmit={(event) => event.preventDefault()}
            >
              <NavIconSvg
                icon="search"
                className="pointer-events-none absolute top-1/2 left-3.5 size-[1.1rem] -translate-y-1/2 text-muted"
              />
              <input
                id="mark-search"
                aria-labelledby="mark-in"
                name="q"
                type="search"
                value={text}
                onChange={(event) => {
                  setMarked(null);
                  search(event.target.value);
                }}
                maxLength={60}
                placeholder="Name, phone or member ID"
                className={`${inputBase} pr-4 pl-10`}
              />
            </Form>
            {marked && (
              <p
                role="status"
                className="mt-3 flex items-center gap-2 callout text-sm"
              >
                <NavIconSvg icon="check" className="size-5 shrink-0" />
                {marked}
              </p>
            )}
            {nothingFound && (
              <p className="mt-4 mb-1 text-center text-sm text-muted">
                No member matches &ldquo;{query}&rdquo;
              </p>
            )}
            {!nothingFound && query && (
              <ul className="mt-3 list-card">
                {candidates.map((member) => (
                  <li
                    key={member.id}
                    className="flex min-h-16 items-center gap-3 list-row py-3"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {member.fullName}
                      </span>
                      <span className="block truncate text-sm text-muted">
                        {joinParts([
                          seesFees && member.owedPaise > 0 ? (
                            <span className="font-medium text-ink">
                              Owes {formatPaise(member.owedPaise)}
                            </span>
                          ) : null,
                          member.memberCode,
                        ])}
                      </span>
                    </span>
                    <ActionForm
                      action={markAttendance}
                      submitLabel="Mark in"
                      pendingLabel="Marking…"
                      variant="outline-dark"
                      className="shrink-0 [&>div]:mt-0 [&>div]:items-end"
                      onSaved={(data) => {
                        setMarked(
                          messageOf(data) ?? `${member.fullName} marked in.`,
                        );
                        search("");
                      }}
                    >
                      <input type="hidden" name="memberId" value={member.id} />
                    </ActionForm>
                  </li>
                ))}
                {alreadyIn.map((member) => (
                  <li
                    key={member.id}
                    className="flex min-h-16 flex-col justify-center list-row py-3"
                  >
                    <span className="block truncate font-medium">
                      {member.fullName}
                    </span>
                    <span className="block truncate text-sm text-muted">
                      Already in · {formatTime(visitAt.get(member.id)!)}
                    </span>
                  </li>
                ))}
                {inactive.map((member) => (
                  <LinkRow
                    key={member.id}
                    href={`/app/members/${member.id}`}
                    title={member.fullName}
                    detail="Inactive · rejoin from their page"
                  />
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section aria-labelledby="in-today">
        <h2 id="in-today" className="px-1 section-title">
          Checked in today
        </h2>
        {visits.length === 0 ? (
          <p className="mt-3 card p-6 text-center text-muted">
            No one has checked in yet today.
          </p>
        ) : (
          <ul className="mt-3 list-card">
            {listed.map((visit) => {
              const member = byId.get(visit.memberId);
              const owes = seesFees && member && member.owedPaise > 0;
              return (
                <LinkRow
                  key={visit.memberId}
                  href={`/app/members/${visit.memberId}`}
                  title={visit.fullName}
                  detail={joinParts([
                    formatTime(visit.checkedInAt),
                    owes ? (
                      <span className="font-medium text-ink">
                        Owes {formatPaise(member.owedPaise)}
                      </span>
                    ) : null,
                    visit.method === "qr"
                      ? "Scanned"
                      : visit.markedBy
                        ? `Marked by ${visit.markedBy}`
                        : "Marked by staff",
                    visit.memberCode,
                  ])}
                />
              );
            })}
            {!showAll && visits.length > latestCount && (
              <li className="list-row px-0!">
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="flex min-h-12 w-full items-center justify-center gap-1.5 text-sm font-medium transition-colors hover:bg-canvas/50"
                >
                  Show all {visits.length}
                  <NavIconSvg icon="chevronDown" className="size-4" />
                </button>
              </li>
            )}
          </ul>
        )}
      </section>
    </>
  );
}

/** The month's chart and figures, loaded on their own. */
function MonthCard({
  month,
  thisMonth,
  today,
}: {
  month: string;
  thisMonth: string;
  today: string;
}) {
  const state = useLoad(
    () => getMonthSummary(month),
    [month],
    "attendance-month",
  );
  const earlier = shiftMonthKey(month, -1);
  const later = shiftMonthKey(month, 1);
  const days = daysInMonth(month);

  let body: React.ReactNode;
  if (state.status === "loading") {
    body = (
      <div role="status" aria-label="Loading the month">
        <Bar className="mt-0 h-24 w-full" />
        <div className="mt-[3.75rem] grid grid-cols-3 gap-2">
          <Bar className="h-[4.5rem] rounded-tile" />
          <Bar className="h-[4.5rem] rounded-tile" />
          <Bar className="h-[4.5rem] rounded-tile" />
        </div>
      </div>
    );
  } else if (state.status === "error") {
    body = <Loaded state={state}>{() => null}</Loaded>;
  } else {
    const summary = state.data;
    const perDay = new Map(summary.perDay.map((row) => [row.day, row.visits]));
    const peakIndex = summary.busiestDay
      ? days.indexOf(summary.busiestDay.day)
      : -1;
    body = (
      <>
        <Columns
          values={days.map((day) => perDay.get(day) ?? 0)}
          highlight={peakIndex >= 0 ? peakIndex : undefined}
          label={`Visits per day in ${formatMonth(month)}`}
          className="h-24"
        />
        <div
          aria-hidden="true"
          className="mt-1.5 flex justify-between text-[0.65rem] text-muted tabular-nums"
        >
          <span>1</span>
          <span>{days.length}</span>
        </div>
        <p
          aria-hidden="true"
          className={`mt-3 flex items-center gap-1.5 text-xs text-muted ${peakIndex >= 0 ? "" : "invisible"}`}
        >
          <span className="size-2 rounded-[2px] bg-ink" />
          Busiest day
        </p>

        <dl className="mt-4 grid grid-cols-3 gap-2">
          <MonthFigure label="Visits">
            {summary.totalVisits.toLocaleString("en-IN")}
          </MonthFigure>
          <MonthFigure label="Members came">
            {summary.members.toLocaleString("en-IN")}
          </MonthFigure>
          <MonthFigure label="Busiest day">
            {summary.busiestDay
              ? formatShortDate(summary.busiestDay.day, today)
              : "None"}
          </MonthFigure>
        </dl>
      </>
    );
  }

  return (
    <section aria-labelledby="month">
      <div className="flex items-center justify-between gap-3 px-1">
        <h2 id="month" className="section-title">
          {formatMonth(month)}
        </h2>
        <nav aria-label="Months" className="flex gap-1.5">
          <Link
            href={{ query: { month: earlier } }}
            aria-label={`Previous month, ${formatMonth(earlier)}`}
            className={stepClass}
          >
            <NavIconSvg icon="chevronLeft" className="size-5" />
          </Link>
          {month < thisMonth ? (
            <Link
              href={{ query: { month: later } }}
              aria-label={`Next month, ${formatMonth(later)}`}
              className={stepClass}
            >
              <NavIconSvg icon="chevronRight" className="size-5" />
            </Link>
          ) : (
            <span
              aria-hidden="true"
              className={`${stepClass} pointer-events-none opacity-35`}
            >
              <NavIconSvg icon="chevronRight" className="size-5" />
            </span>
          )}
        </nav>
      </div>
      <div className="mt-3 card p-5 sm:p-6">
        {body}
        {/* Under the figures, so the heading row fits a narrow phone. */}
        {month < thisMonth && (
          <Link href="/app/attendance" className="mt-4 btn-chip w-full">
            Back to this month
          </Link>
        )}
      </div>
    </section>
  );
}

function MonthFigure({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col rounded-tile bg-canvas p-3">
      <dt className="text-xs leading-tight text-muted">{label}</dt>
      <dd className="mt-auto truncate pt-1 text-lg font-semibold tracking-tight tabular-nums">
        {children}
      </dd>
    </div>
  );
}
