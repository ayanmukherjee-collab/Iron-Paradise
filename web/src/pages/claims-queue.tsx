// Payments members made in the app, waiting for the owner or a manager to
// check the gym's business UPI app and confirm them (owner's decisions of
// 2026-11-28).
import { ActionForm } from "@/components/ui/action-form";
import { Field, inputClass } from "@/components/ui/field";
import { formatDateTime, todayAtGym } from "@/lib/dates";
import { formatPaise, paiseToInput } from "@/lib/money";
import { monthsText } from "@/payments/pay-options";
import { confirmPaymentClaim, rejectPaymentClaim } from "../actions/self-pay";
import type { PendingClaim } from "../data/self-pay";

export function ClaimsQueue({ claims }: { claims: PendingClaim[] }) {
  if (claims.length === 0) return null;
  const today = todayAtGym();
  return (
    <section className="mt-5">
      <h2 className="px-1 section-title">To confirm</h2>
      <p className="mt-1 px-1 text-sm text-muted">
        Paid in the app. Check your UPI business app for each one (the note
        shows their member ID), then confirm it.
      </p>
      <ul className="mt-3 list-card">
        {claims.map((claim) => (
          <li key={claim.id} className="list-row py-3">
            <details className="group">
              <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 select-none [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">
                    {claim.fullName}{" "}
                    <span className="font-mono text-sm text-muted">
                      {claim.memberCode}
                    </span>
                  </span>
                  <span className="block truncate text-sm text-muted">
                    {monthsText(claim.months)} ·{" "}
                    {formatDateTime(claim.createdAt)}
                    {claim.utr && ` · UTR ${claim.utr}`}
                  </span>
                </span>
                <span className="shrink-0 text-lg font-semibold tabular-nums">
                  {formatPaise(claim.amountPaise)}
                </span>
              </summary>
              <div className="mt-3 grid gap-5 border-t border-line pt-4 sm:grid-cols-2">
                <ActionForm
                  action={confirmPaymentClaim}
                  submitLabel="Confirm"
                  className="space-y-3"
                >
                  <input type="hidden" name="claimId" value={claim.id} />
                  <input type="hidden" name="memberId" value={claim.memberId} />
                  <Field label="Amount received (₹)">
                    <input
                      name="amount"
                      inputMode="decimal"
                      required
                      defaultValue={paiseToInput(claim.amountPaise)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Paid on">
                    <input
                      name="paidOn"
                      type="date"
                      required
                      max={today}
                      defaultValue={todayAtGym(claim.createdAt)}
                      className={inputClass}
                    />
                  </Field>
                </ActionForm>
                <ActionForm
                  action={rejectPaymentClaim}
                  submitLabel="Not received"
                  variant="outline-dark"
                  className="space-y-3"
                >
                  <input type="hidden" name="claimId" value={claim.id} />
                  <Field label="Why (they'll see this)">
                    <input
                      name="reason"
                      required
                      maxLength={200}
                      placeholder="No payment came in. Please pay again."
                      className={inputClass}
                    />
                  </Field>
                </ActionForm>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
