// What a member owes, in the words every list uses (Members and Payments),
// so the two screens never describe the same person differently.
import { Fragment, type ReactNode } from "react";
import { formatShortDate, type IsoDate } from "@/lib/dates";
import { formatPaise } from "@/lib/money";
import type { Standing } from "@/payments/ledger";

/**
 * "Overdue ₹1,200" / "Due now ₹600" in ink, "Due 2 Dec" / "Due today" in
 * the muted line, or nothing. A frozen member's unpaid fee is plain
 * "₹600 unpaid", since the money figures don't count it. `paidUp` adds
 * "Paid up to 2 Mar 2027" for lists about money.
 */
export function moneyWords(
  row: {
    standing: Standing | null;
    owedPaise: number;
    nextDue: IsoDate | null;
    frozen?: boolean;
  },
  today: IsoDate,
  { paidUp = false }: { paidUp?: boolean } = {},
): ReactNode | null {
  const { standing, owedPaise, nextDue, frozen } = row;
  if (owedPaise > 0 && frozen) return `${formatPaise(owedPaise)} unpaid`;
  if (standing === "overdue" || owedPaise > 0) {
    return (
      <span className="font-medium text-ink">
        {standing === "overdue" ? "Overdue" : "Due now"}{" "}
        {formatPaise(owedPaise)}
      </span>
    );
  }
  if (standing === "due" && nextDue) {
    return nextDue === today
      ? "Due today"
      : `Due ${formatShortDate(nextDue, today)}`;
  }
  if (paidUp && standing === "paid" && nextDue) {
    return `Paid up to ${formatShortDate(nextDue, today)}`;
  }
  return null;
}

/** Parts of a muted line joined with " · ", empty ones dropped. */
export function joinParts(parts: ReactNode[]): ReactNode {
  return parts
    .filter((part) => part !== null && part !== undefined && part !== "")
    .map((part, index) => (
      <Fragment key={index}>
        {index > 0 && " · "}
        {part}
      </Fragment>
    ));
}
