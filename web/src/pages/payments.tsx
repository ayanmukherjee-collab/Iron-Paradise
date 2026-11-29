// Mirrors src/app/app/payments/page.tsx.
import { useMemo } from "react";
import { todayAtGym } from "@/lib/dates";
import { ExportMenu } from "@/payments/components/export-menu";
import {
  MoneyCards,
  shortMonth,
  type MoneyFigures,
} from "@/payments/components/money-cards";
import { PaymentSheet } from "@/payments/components/payment-sheet";
import { useViewer, viewerCan } from "../auth/viewer";
import { getPaymentSheet, type SheetRow } from "../data/payments";
import { listPendingClaims, type PendingClaim } from "../data/self-pay";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { ClaimsQueue } from "./claims-queue";

export function PaymentsPage() {
  useTitle("Payments");
  const canConfirm = viewerCan(useViewer(), "payments.record");
  // No month columns: this list never shows them (only the export does).
  const state = useLoad(
    async () => {
      const [rows, claims] = await Promise.all([
        getPaymentSheet([]),
        canConfirm ? listPendingClaims() : Promise.resolve([]),
      ]);
      return { rows, claims };
    },
    [canConfirm],
    "payments",
  );
  return (
    <section>
      {/* Outside Loaded, so the header stays put while the list loads. */}
      <header className="page-header flex items-center justify-between gap-3">
        <h1 className="page-title">Payments</h1>
        <ExportMenu />
      </header>
      <div className="max-w-3xl">
        <Loaded state={state}>{(data) => <PaymentsView {...data} />}</Loaded>
      </div>
    </section>
  );
}

function PaymentsView({
  rows: allRows,
  claims,
}: {
  rows: SheetRow[];
  claims: PendingClaim[];
}) {
  const today = todayAtGym();
  const waiting = useMemo(
    () => new Set(claims.map((claim) => claim.memberId)),
    [claims],
  );
  const thisMonth = today.slice(0, 7);
  // ₹0 members are left out of payments altogether.
  const rows = allRows.filter((row) => row.feePaise !== 0);
  // Dues count only for members being billed now: not removed or frozen
  // ones (owner's decision of 2026-11-28).
  const billed = rows.filter((row) => row.isActive && !row.frozen);
  const figures: MoneyFigures = {
    outstandingPaise: billed.reduce((sum, row) => sum + row.owedPaise, 0),
    owing: billed.filter((row) => row.owedPaise > 0).length,
    overdue: billed.filter((row) => row.standing === "overdue").length,
    collectedPaise: allRows.reduce(
      (sum, row) => sum + row.paidThisMonthPaise,
      0,
    ),
  };

  return (
    <>
      <ClaimsQueue claims={claims} />

      {/* No Overdue tile: the Overdue chip below counts and filters them. */}
      <div className="mt-5 grid grid-cols-2 gap-4">
        <MoneyCards
          figures={figures}
          monthLabel={shortMonth(thisMonth)}
          links={false}
          showOverdue={false}
        />
      </div>

      <div className="mt-4">
        <PaymentSheet rows={rows} today={today} claimMemberIds={waiting} />
      </div>
    </>
  );
}
