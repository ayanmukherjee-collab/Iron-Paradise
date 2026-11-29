import { StatCard } from "@/components/ui/viz";
import { formatPaise } from "@/lib/money";

export interface MoneyFigures {
  /** Owed across every membership, right now. */
  outstandingPaise: number;
  /** Members owing anything. */
  owing: number;
  /** Members past a due date. */
  overdue: number;
  /** Counted payments dated this calendar month. */
  collectedPaise: number;
}

/**
 * The money picture as separate cards: due, collected and (optionally)
 * overdue, each a figure with a plain label. Returned as siblings so the
 * page's own grid places them.
 */
export function MoneyCards({
  figures,
  monthLabel,
  links = true,
  showOverdue = true,
}: {
  figures: MoneyFigures;
  /** Short month name for the collected card, e.g. "Nov". */
  monthLabel: string;
  links?: boolean;
  /** Home lists overdue members under "Needs you", Payments has its chip. */
  showOverdue?: boolean;
}) {
  const { outstandingPaise, owing, overdue, collectedPaise } = figures;
  return (
    <>
      <StatCard
        href={links ? "/app/payments" : undefined}
        icon="payments"
        label={
          owing > 0
            ? `Due from ${owing} ${owing === 1 ? "member" : "members"}`
            : "Nothing due"
        }
        figure={formatPaise(outstandingPaise)}
      />
      <StatCard
        href={links ? "/app/payments" : undefined}
        icon="rupee"
        label={`Collected in ${monthLabel}`}
        figure={formatPaise(collectedPaise)}
      />
      {showOverdue && (
        <StatCard
          href={links ? "/app/members?filter=overdue" : undefined}
          icon="clock"
          label={overdue === 1 ? "Overdue member" : "Overdue members"}
          figure={overdue}
        />
      )}
    </>
  );
}

/** "Nov" for a "2026-11" month key. */
export function shortMonth(month: string): string {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    month: "short",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, number - 1, 1)));
}
