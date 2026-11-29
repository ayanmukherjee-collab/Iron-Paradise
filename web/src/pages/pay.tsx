// Record a payment: which plan it pays for (how many months) and the money
// actually received. The member's price list suggests an amount, but the
// amount typed is what every total and chart counts.
import { useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { ActionForm, messageOf } from "@/components/ui/action-form";
import { BackLink } from "@/components/ui/back-link";
import { Field, inputClass } from "@/components/ui/field";
import Link from "@/components/ui/link";
import { formatDate, formatShortDate, todayAtGym } from "@/lib/dates";
import { formatPaise, paiseToInput, parseRupees } from "@/lib/money";
import { PaymentFields } from "@/payments/components/payment-fields";
import { skipText } from "@/payments/describe";
import {
  cheapestQuote,
  feePrices,
  listLabel,
  withCardio,
  type PlanPrice,
} from "@/payments/pay-options";
import { firstPaymentNextDue, nextDueAfter } from "@/payments/plan-quote";
import { recordPayment, rejoinAndPay } from "../actions/payments";
import { listPlans, type Plan } from "../data/members";
import { getPaymentForm, type PaymentFormData } from "../data/payments";
import {
  getMemberPricing,
  getPaySettings,
  listPriceLists,
  type PriceList,
} from "../data/prices";
import { Loaded, useLoad, useTitle } from "../data/use-load";
import { NotFound } from "./not-found";

export function RecordPaymentPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  useTitle("Record payment");
  const state = useLoad(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
    const [form, plans, pricing] = await Promise.all([
      getPaymentForm(id),
      listPlans(true),
      getMemberPricing(id),
    ]);
    if (!form) return null;
    // Rejoining: staff choose their list (or a fee) here.
    const rejoinPricing = form.rejoin
      ? await Promise.all([listPriceLists(), getPaySettings()]).then(
          ([lists, settings]) => ({
            lists: lists.filter((list) => list.isActive && list.monthlyPaise),
            cardioPaise: settings.cardioPaise,
          }),
        )
      : null;
    return { form, plans, prices: pricing?.prices ?? [], rejoinPricing };
  }, [id]);
  return (
    <Loaded state={state}>
      {(loaded) =>
        loaded ? (
          <PaymentForm {...loaded} period={params.get("period")} />
        ) : (
          <NotFound />
        )
      }
    </Loaded>
  );
}

function PaymentForm({
  form,
  plans,
  prices: currentPrices,
  rejoinPricing,
  period,
}: {
  form: PaymentFormData;
  plans: Plan[];
  /** What each plan costs this member (data/prices.ts). */
  prices: PlanPrice[];
  rejoinPricing: { lists: PriceList[]; cardioPaise: number } | null;
  period: string | null;
}) {
  const today = todayAtGym();
  // Rejoining: the list (or fee) chosen here prices the plans.
  const [listId, setListId] = useState(() => {
    const lists = rejoinPricing?.lists ?? [];
    const last = form.rejoin?.priceListId;
    return lists.some((list) => list.id === last)
      ? last!
      : (lists[0]?.id ?? "");
  });
  const [cardio, setCardio] = useState(form.rejoin?.cardio ?? false);
  const [customFee, setCustomFee] = useState("");
  const rejoinList =
    rejoinPricing?.lists.find((list) => list.id === listId) ?? null;
  const prices = !rejoinPricing
    ? currentPrices
    : rejoinList
      ? cardio
        ? withCardio(rejoinList.prices, rejoinPricing.cardioPaise)
        : rejoinList.prices
      : feePrices(plans, parseRupees(customFee) ?? 0);
  const initial =
    form.periods.find((p) => String(p.index) === period) ?? form.periods[0];
  const [firstPeriod, setFirstPeriod] = useState(initial?.index ?? 0);
  // Nothing is filled in: staff pick the plan and type what they received.
  const [planId, setPlanId] = useState<string | null>(null);
  const [duesFrom, setDuesFrom] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  // What the last save said. It stays up after the fresh figures load,
  // when the form below starts over.
  const [saved, setSaved] = useState<string | null>(null);

  // After a save the screen loads fresh figures: start the form over, so
  // the payment just recorded isn't left in the boxes to send twice.
  const [loadedForm, setLoadedForm] = useState(form);
  const [formKey, setFormKey] = useState(0);
  if (loadedForm !== form) {
    setLoadedForm(form);
    setFirstPeriod(form.periods[0]?.index ?? 0);
    setPlanId(null);
    setDuesFrom("");
    setFormKey((key) => key + 1);
  }

  const picked = plans.find((plan) => plan.id === planId) ?? null;
  const months = picked?.durationMonths ?? 0;
  const quote = picked ? cheapestQuote(months, prices) : null;
  const start = form.periods.find((p) => p.index === firstPeriod);
  // Starting later than the oldest unpaid month skips the months before it
  // (ledger.ts): say so before saving.
  const skipping = form.firstPayment
    ? []
    : form.periods.filter((p) => p.index < firstPeriod);
  const nextDue = picked
    ? form.firstPayment
      ? firstPaymentNextDue(duesFrom || paidOn, months)
      : nextDueAfter(form.periods, firstPeriod, months)
    : null;
  const oldestOverdue = form.periods.find((p) => p.status === "overdue");
  const firstName = form.member.fullName.split(/\s+/)[0];

  return (
    <section>
      <header className="page-header">
        <BackLink
          href={`/app/members/${form.member.id}`}
          label={form.member.fullName}
          className="mb-1"
        />
        <h1 className="page-title">Record payment</h1>
        <p className="mt-1 text-sm text-muted">
          {form.member.memberCode} ·{" "}
          {form.rejoin
            ? "Not a member now"
            : form.feePaise === 0
              ? "Free"
              : `${formatPaise(form.feePaise)} a month`}
        </p>
        {form.owedPaise > 0 ? (
          <p className="mt-1 font-medium">
            Owes {formatPaise(form.owedPaise)}
            {oldestOverdue
              ? ` · since ${formatShortDate(oldestOverdue.dueOn, today)}`
              : form.periods[0]?.dueOn === today
                ? " · due today"
                : ""}
          </p>
        ) : (
          !form.rejoin &&
          !form.firstPayment &&
          form.periods[0] && (
            <p className="mt-1 font-medium">
              Paid up · next due {formatDate(form.periods[0].dueOn)}
            </p>
          )
        )}
      </header>

      <div className="max-w-2xl">
        {saved && (
          <div className="mt-6">
            <p role="status" className="callout">
              {saved}
            </p>
            <Link
              href={`/app/members/${form.member.id}`}
              className="mt-3 btn-chip min-h-11"
            >
              Back to {firstName}
            </Link>
          </div>
        )}

        {form.periods.length === 0 ? (
          <p className="mt-6 rounded-card bg-white p-6 text-center text-muted shadow-card">
            Nothing to pay right now
          </p>
        ) : plans.length === 0 ? (
          <p className="mt-6 callout">
            Add a plan (Monthly, Quarterly…) in Settings first. A payment is
            recorded against a plan&apos;s length.
          </p>
        ) : (
          <ActionForm
            key={formKey}
            action={form.rejoin ? rejoinAndPay : recordPayment}
            submitLabel={
              form.rejoin ? "Rejoin and record payment" : "Record payment"
            }
            onSaved={(data) => setSaved(messageOf(data))}
            className="mt-6 space-y-5"
          >
            <input type="hidden" name="memberId" value={form.member.id} />
            <input
              type="hidden"
              name="membershipId"
              value={form.membershipId}
            />
            <input type="hidden" name="months" value={months || ""} />
            {form.frozenSince && (
              <>
                <input type="hidden" name="endFreeze" value="on" />
                <p className="callout text-sm">
                  Frozen since {formatDate(form.frozenSince)}. Saving ends the
                  freeze, so their months start again from today.
                </p>
              </>
            )}
            {form.rejoin && rejoinPricing && (
              <>
                <p className="callout text-sm">
                  Not a member right now. Saving makes them a member again, with
                  this as their first payment. What they left unpaid before
                  isn&apos;t counted.
                </p>
                {rejoinPricing.lists.length > 0 && (
                  <Field label="Price list">
                    <select
                      name="priceListId"
                      value={listId}
                      onChange={(event) => setListId(event.target.value)}
                      className={inputClass}
                    >
                      {rejoinPricing.lists.map((list) => (
                        <option key={list.id} value={list.id}>
                          {listLabel(list.name, list.monthlyPaise)}
                        </option>
                      ))}
                      <option value="">Custom fee</option>
                    </select>
                  </Field>
                )}
                {rejoinList ? (
                  <label className="flex min-h-12 items-center gap-3 text-base">
                    <input
                      type="checkbox"
                      name="cardio"
                      checked={cardio}
                      onChange={(event) => setCardio(event.target.checked)}
                      className="size-5 rounded accent-ink"
                    />
                    Cardio, {formatPaise(rejoinPricing.cardioPaise)} a month
                    extra
                  </label>
                ) : (
                  <Field
                    label="Monthly fee (₹)"
                    hint="What they'll pay each month. Use 0 for a free member."
                  >
                    <input
                      name="fee"
                      inputMode="decimal"
                      required
                      value={customFee}
                      onChange={(event) => setCustomFee(event.target.value)}
                      className={inputClass}
                    />
                  </Field>
                )}
              </>
            )}

            <fieldset>
              <legend className="text-sm font-semibold">Pays for</legend>
              {/* One plan a row on a phone, so none is left alone. */}
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                {plans.map((plan) => {
                  const on = plan.id === planId;
                  const price = cheapestQuote(plan.durationMonths, prices);
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setPlanId(on ? null : plan.id);
                        setSaved(null);
                      }}
                      className={`flex min-h-14 min-w-0 items-center justify-between gap-3 rounded-control px-4 py-2 text-left ring-1 transition-colors ${on ? "bg-ink text-white ring-ink" : "bg-white ring-line hover:ring-ink/30"}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          {plan.name}
                        </span>
                        <span
                          className={`block text-xs ${on ? "text-white/70" : "text-muted"}`}
                        >
                          {plan.durationMonths}{" "}
                          {plan.durationMonths === 1 ? "month" : "months"}
                        </span>
                      </span>
                      {price && (
                        <span className="shrink-0 font-semibold tabular-nums">
                          {formatPaise(price.pricePaise)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-sm text-muted" aria-live="polite">
                {picked ? (
                  <>
                    Pays {months} {months === 1 ? "month" : "months"}
                    {start && !form.firstPayment
                      ? ` from ${formatDate(start.dueOn)}`
                      : ""}
                    {nextDue ? (
                      <>
                        . Next due{" "}
                        <strong className="text-ink">
                          {formatDate(nextDue)}
                        </strong>
                      </>
                    ) : null}
                    .
                  </>
                ) : (
                  "Pick how many months this pays for."
                )}
              </p>
            </fieldset>

            {form.firstPayment ? (
              <>
                {/* The first payment starts the dues, from any day. */}
                <input
                  type="hidden"
                  name="firstPeriod"
                  value={form.periods[0].index}
                />
                <Field
                  label="Months start on"
                  hint="Leave empty to start on the day they paid."
                >
                  <input
                    name="duesFrom"
                    type="date"
                    value={duesFrom}
                    onChange={(event) => setDuesFrom(event.target.value)}
                    className={inputClass}
                  />
                </Field>
              </>
            ) : form.periods.length === 1 ? (
              // Only one month to start from: the sentence above names it.
              <input
                type="hidden"
                name="firstPeriod"
                value={form.periods[0].index}
              />
            ) : (
              <Field label="Starting from">
                <select
                  name="firstPeriod"
                  value={firstPeriod}
                  onChange={(event) =>
                    setFirstPeriod(Number(event.target.value))
                  }
                  className={inputClass}
                >
                  {form.periods.map((option) => (
                    <option key={option.index} value={option.index}>
                      {formatDate(option.dueOn)}
                      {option.status === "overdue" ? " · overdue" : ""}
                    </option>
                  ))}
                </select>
                {skipping.length > 0 && (
                  <p className="mt-2 callout text-sm" aria-live="polite">
                    Skips{" "}
                    {skipText({
                      from: skipping[0].dueOn,
                      to: skipping[skipping.length - 1].dueOn,
                      months: skipping.length,
                    })}
                    . {skipping.length === 1 ? "It won't" : "They won't"} be
                    owed.
                  </p>
                )}
              </Field>
            )}
            <PaymentFields
              today={today}
              onPaidOnChange={setPaidOn}
              amountExtra={
                quote && (
                  <button
                    type="button"
                    onClick={(event) => {
                      const amount =
                        event.currentTarget.form?.elements.namedItem("amount");
                      if (amount instanceof HTMLInputElement) {
                        amount.value = paiseToInput(quote.pricePaise);
                        amount.focus();
                      }
                    }}
                    className="mt-2 btn-chip min-h-11"
                  >
                    Use their price {formatPaise(quote.pricePaise)}
                  </button>
                )
              }
            />
          </ActionForm>
        )}
      </div>
    </section>
  );
}
