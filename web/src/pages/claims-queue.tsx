// Payments members made in the app, waiting for the owner or a manager to
// check the gym's business UPI app and confirm them (owner's decisions of
// 2026-11-28).
import { useState } from "react";
import { ActionForm, messageOf } from "@/components/ui/action-form";
import { Field, inputClass } from "@/components/ui/field";
import { Row } from "@/components/ui/setting-row";
import { Tabs } from "@/components/ui/tabs";
import { formatDateTime, todayAtGym } from "@/lib/dates";
import { formatPaise, paiseToInput } from "@/lib/money";
import { monthsText } from "@/payments/pay-options";
import { confirmPaymentClaim, rejectPaymentClaim } from "../actions/self-pay";
import type { PendingClaim } from "../data/self-pay";

export function ClaimsQueue({ claims }: { claims: PendingClaim[] }) {
  // A confirmed or turned-down claim leaves the list on the refresh, taking
  // its form's message with it, so the last result is kept here.
  const [done, setDone] = useState<string | null>(null);
  if (claims.length === 0 && !done) return null;
  const today = todayAtGym();
  return (
    <section className="mt-5">
      <h2 className="px-1 section-title">To confirm</h2>
      {done && (
        <p role="status" className="mt-3 callout">
          {done}
        </p>
      )}
      {claims.length > 0 && (
        <>
          <p className="mt-1 px-1 text-sm text-muted">
            Check your UPI app for each one, then confirm.
          </p>
          <ul className="mt-3 list-card">
            {claims.map((claim) => (
              <li key={claim.id} className="list-row">
                <Row
                  group="claim-row"
                  title={claim.fullName}
                  detail={`${formatPaise(claim.amountPaise)} for ${monthsText(claim.months)} · ${formatDateTime(claim.createdAt)}`}
                >
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
                    {claim.utr && (
                      <>
                        <dt className="text-muted">UTR</dt>
                        <dd className="font-mono break-all">{claim.utr}</dd>
                      </>
                    )}
                    <dt className="text-muted">UPI note</dt>
                    <dd className="font-mono">
                      {claim.memberCode} · {monthsText(claim.months)}
                    </dd>
                  </dl>
                  <p className="mt-3 text-sm text-muted">
                    Confirm only once you see {formatPaise(claim.amountPaise)}{" "}
                    in your UPI app. It&apos;s recorded as a UPI payment for{" "}
                    {monthsText(claim.months)}.
                  </p>
                  <div className="mt-5">
                    <Tabs
                      label="Did the money come in?"
                      tabs={[
                        {
                          id: "confirm",
                          label: "Confirm",
                          content: (
                            <ActionForm
                              action={confirmPaymentClaim}
                              submitLabel="Confirm"
                              className="max-w-lg space-y-4"
                              onSaved={(data) =>
                                setDone(
                                  `${claim.fullName}: ${messageOf(data) ?? "Confirmed."}`,
                                )
                              }
                            >
                              <input
                                type="hidden"
                                name="claimId"
                                value={claim.id}
                              />
                              <input
                                type="hidden"
                                name="memberId"
                                value={claim.memberId}
                              />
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
                          ),
                        },
                        {
                          id: "reject",
                          label: "Not received",
                          content: (
                            <ActionForm
                              action={rejectPaymentClaim}
                              submitLabel="Not received"
                              variant="outline-dark"
                              className="max-w-lg space-y-4"
                              onSaved={(data) =>
                                setDone(
                                  `${claim.fullName}: ${messageOf(data) ?? "Turned down."}`,
                                )
                              }
                            >
                              <input
                                type="hidden"
                                name="claimId"
                                value={claim.id}
                              />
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
                          ),
                        },
                      ]}
                    />
                  </div>
                </Row>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
