// What each member owes, worked out from the ledger every time (brief §4.4,
// §4.5). Pure functions over plain data, like members/billing.ts, so the
// money rules can be tested exhaustively and every screen agrees.
//
// A membership has numbered periods: period 0 falls due on the billing start
// (the first payment's day, or the joining day until then), period n on that
// date n months later (moved by staff's due changes, pushed back by
// freezes). Each period owes the agreed fee in force on its due date.
//
// A payment is the money staff took and how many months it pays for (one
// of the plans). It pays for exactly those months, from its first period on,
// whatever the amount: the amount is a record of money received, for the
// totals and charts, and never decides what is paid. So there are no part-
// paid months, and nothing is ever worked out from a fee.
//
// A payment also settles every unpaid month before the one it starts from.
// Staff pick where a payment starts, and starting it later skips the months
// in between (owner's decision of 2026-11-28: a member back after months
// away pays on from the month they return, and a month waived at the desk is
// simply left behind). Skipped months owe nothing. It is worked out from the
// payments, never stored, so voiding the payment brings the months back.
import { addDays, type IsoDate } from "@/lib/dates";
import {
  dueDates,
  feeOn,
  maxPeriods,
  type FeeChange,
  type MembershipFacts,
} from "@/members/billing";

/** Unpaid periods count as "due" from this many days before their due date. */
export const dueSoonDays = 3;

export interface LedgerPayment {
  id: string;
  firstPeriod: number;
  /** How many months, from firstPeriod on, this payment pays for. */
  months: number;
  amountPaise: number;
  /** Orders payments that start on the same period. */
  createdAt: Date;
}

export type PeriodStatus =
  "paid" | "due" | "overdue" | "upcoming" | "free" | "skipped";

export interface PeriodState {
  index: number;
  dueOn: IsoDate;
  feePaise: number;
  /** The fee when a payment covers this month, else 0. */
  paidPaise: number;
  status: PeriodStatus;
}

/** Still to be paid: not paid, not free, and not skipped by a payment. */
export function isOpen(period: PeriodState): boolean {
  return period.status !== "skipped" && period.paidPaise < period.feePaise;
}

/** A member's position as a whole, for lists, filters and reminders. */
export type Standing = "paid" | "due" | "overdue" | "free";

export interface Ledger {
  /**
   * Every period due up to a few days ahead, the next one after that, and
   * any further periods paid in advance.
   */
  periods: PeriodState[];
  /** Unpaid fees on periods already due. */
  owedPaise: number;
  /**
   * Months paid for that have no date yet (an open-ended freeze holds them);
   * they are paid as soon as the freeze ends.
   */
  creditMonths: number;
  /** The earliest period not yet paid in full; what to collect next. */
  nextUnpaid: PeriodState | null;
  standing: Standing;
  /** The periods each payment pays for, by payment id. */
  coverage: Map<string, Coverage>;
}

export interface Coverage {
  first: PeriodState;
  last: PeriodState;
}

export interface MembershipWithFees extends MembershipFacts {
  fees: FeeChange[];
}

interface Period {
  index: number;
  dueOn: IsoDate;
  feePaise: number;
  paidPaise: number;
  /** Unpaid, but a payment starts after it (see the top of this file). */
  skipped?: boolean;
}

/**
 * Generates a membership's periods on demand. A period exists while it can
 * be dated (no open-ended freeze holds it) and falls due before the
 * membership ended: someone who leaves is not billed for the day they left.
 */
function periodSource(membership: MembershipWithFees) {
  const periods: Period[] = [];
  const dueOnFor = dueDates(membership);
  let exhausted = false;

  return function periodAt(index: number): Period | null {
    while (!exhausted && periods.length <= index) {
      const next = periods.length;
      const dueOn = next < maxPeriods ? dueOnFor(next) : null;
      if (
        dueOn === null ||
        (membership.endedOn !== null && dueOn >= membership.endedOn)
      ) {
        exhausted = true;
        break;
      }
      periods.push({
        index: next,
        dueOn,
        feePaise: feeOn(membership.fees, dueOn) ?? 0,
        paidPaise: 0,
      });
    }
    return periods[index] ?? null;
  };
}

/**
 * `horizon` is today plus dueSoonDays, worked out once by the caller rather
 * than once per period.
 */
function statusOf(
  period: Period,
  today: IsoDate,
  horizon: IsoDate,
): PeriodStatus {
  if (period.feePaise === 0) return "free";
  if (period.paidPaise >= period.feePaise) return "paid";
  if (period.skipped) return "skipped";
  if (period.dueOn < today) return "overdue";
  if (period.dueOn <= horizon) return "due";
  return "upcoming";
}

function standingOf(
  periods: PeriodState[],
  membership: MembershipWithFees,
  today: IsoDate,
  horizon: IsoDate,
): Standing {
  if (periods.some((p) => isOpen(p) && p.dueOn < today)) return "overdue";
  if (periods.some((p) => isOpen(p) && p.dueOn <= horizon)) return "due";
  if (feeOn(membership.fees, today) === 0) return "free";
  return "paid";
}

/**
 * Marks the unpaid months before the latest month a payment starts from
 * (see the top of this file). Only months that can be dated are marked.
 */
function markSkipped(
  periodAt: (index: number) => Period | null,
  payments: LedgerPayment[],
): void {
  const latestStart = payments.reduce(
    (latest, payment) => Math.max(latest, payment.firstPeriod),
    -1,
  );
  for (let index = 0; index < latestStart; index++) {
    const period = periodAt(index);
    if (!period) break;
    if (period.feePaise > 0 && period.paidPaise < period.feePaise) {
      period.skipped = true;
    }
  }
}

/** Works out every period's fee, payments and status for one membership. */
export function buildLedger(
  membership: MembershipWithFees,
  payments: LedgerPayment[],
  today: IsoDate,
): Ledger {
  const periodAt = periodSource(membership);
  const ordered = [...payments].sort(
    (a, b) =>
      a.firstPeriod - b.firstPeriod ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );

  // Months paid for that can't be dated yet, counted once each.
  const undated = new Set<number>();
  let lastPaid = -1;
  const filled = new Map<string, { first: number; last: number }>();
  for (const payment of ordered) {
    for (let i = 0; i < payment.months; i++) {
      const index = payment.firstPeriod + i;
      const period = periodAt(index);
      if (!period) {
        undated.add(index);
        continue;
      }
      period.paidPaise = period.feePaise;
      lastPaid = Math.max(lastPaid, index);
      const span = filled.get(payment.id);
      filled.set(payment.id, { first: span?.first ?? index, last: index });
    }
  }
  markSkipped(periodAt, ordered);

  const horizon = addDays(today, dueSoonDays);
  const periods: PeriodState[] = [];
  for (let index = 0; ; index++) {
    const period = periodAt(index);
    if (!period) break;
    periods.push({ ...period, status: statusOf(period, today, horizon) });
    if (period.dueOn > horizon && index > lastPaid) break;
  }

  const owedPaise = periods
    .filter((period) => period.dueOn <= today && isOpen(period))
    .reduce((sum, period) => sum + period.feePaise - period.paidPaise, 0);

  const coverage = new Map<string, Coverage>();
  for (const [id, span] of filled) {
    coverage.set(id, { first: periods[span.first], last: periods[span.last] });
  }

  return {
    periods,
    owedPaise,
    creditMonths: undated.size,
    nextUnpaid: periods.find(isOpen) ?? null,
    standing: standingOf(periods, membership, today, horizon),
    coverage,
  };
}

export interface SkippedRun {
  from: IsoDate;
  to: IsoDate;
  months: number;
}

/**
 * The skipped months just before `index`, which the payment starting there
 * left behind; null when the month before it isn't skipped.
 */
export function skippedBefore(
  ledger: Ledger,
  index: number,
): SkippedRun | null {
  let first = index;
  while (first > 0 && ledger.periods[first - 1]?.status === "skipped") first--;
  if (first === index) return null;
  return {
    from: ledger.periods[first].dueOn,
    to: ledger.periods[index - 1].dueOn,
    months: index - first,
  };
}

/**
 * The first due date on or after `today`, read off the periods the ledger
 * has already dated. For an open membership, and the `today` the ledger was
 * built for, this is exactly members/billing's nextDueDate (the periods run
 * past today, and stop where an open-ended freeze holds the next one), without
 * working every due date out a second time.
 */
export function nextDueFromLedger(
  ledger: Ledger,
  today: IsoDate,
): IsoDate | null {
  return ledger.periods.find((period) => period.dueOn >= today)?.dueOn ?? null;
}

/**
 * The period a due-date change moves (with every later one): the first not
 * paid in full, so months already owed move too while months already paid
 * keep their dates. Free months in the past are skipped; with every listed
 * month paid ahead, the month after them.
 */
export function reschedulablePeriod(ledger: Ledger, today: IsoDate): number {
  const open = ledger.periods.find(
    (period) =>
      isOpen(period) || (period.feePaise === 0 && period.dueOn >= today),
  );
  return open?.index ?? (ledger.periods.at(-1)?.index ?? -1) + 1;
}

/**
 * Periods a new payment can start from: anything not yet paid, then future
 * periods, so staff can take an advance. Oldest first, because money usually
 * settles the oldest debt.
 */
export function payablePeriods(
  membership: MembershipWithFees,
  payments: LedgerPayment[],
  today: IsoDate,
  ahead = 12,
): PeriodState[] {
  const ledger = buildLedger(membership, payments, today);
  const open = ledger.periods.filter(isOpen);

  const periodAt = periodSource(membership);
  const horizon = addDays(today, dueSoonDays);
  const lastKnown = ledger.periods.at(-1)?.index ?? -1;
  const future: PeriodState[] = [];
  for (let index = lastKnown + 1; future.length < ahead; index++) {
    const period = periodAt(index);
    if (!period) break;
    if (period.feePaise > 0)
      future.push({ ...period, status: statusOf(period, today, horizon) });
  }
  return [...open, ...future];
}
