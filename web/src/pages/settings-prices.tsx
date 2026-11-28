// Settings → Price lists (owner): what each plan costs on each list, who is
// on which, and the cardio add-on (owner's decisions of 2026-11-28).
import { ActionForm } from "@/components/ui/action-form";
import { Checkbox, Field, inputClass } from "@/components/ui/field";
import { formatPaise, paiseToInput } from "@/lib/money";
import { monthsText } from "@/payments/pay-options";
import { upiLink } from "@/payments/upi";
import {
  assignPriceList,
  saveCardioPrice,
  savePriceList,
} from "../actions/prices";
import { saveUpiSettings } from "../actions/self-pay";
import type { Plan } from "../data/members";
import type { PriceList } from "../data/prices";
import { AddRow, Row } from "./settings-rows";

export interface PriceListsData {
  lists: PriceList[];
  /** Current memberships on each list; null key: on no list. */
  counts: Map<string | null, number>;
  /** Active members on no list, by monthly fee. */
  unlisted: Map<number, string[]>;
  cardioPaise: number;
  upiId: string | null;
  upiName: string | null;
}

/**
 * The gym's business UPI ID, which members pay to from the app. Blank turns
 * paying in the app off: members then see the desk.
 */
export function UpiSection({
  upiId,
  upiName,
}: {
  upiId: string | null;
  upiName: string | null;
}) {
  return (
    <section>
      <h2 className="px-1 section-title">Paying in the app</h2>
      <p className="mt-1 px-1 text-sm text-muted">
        Members pay to this UPI ID with any UPI app, then tap &ldquo;I&apos;ve
        paid&rdquo;. You confirm each payment on the Payments page once it shows
        up in your UPI app.
      </p>
      <ul className="mt-3 list-card">
        <li className="list-row">
          <Row
            title="UPI ID"
            detail={upiId ? `${upiId}${upiName ? ` · ${upiName}` : ""}` : "Off"}
          >
            <ActionForm
              action={saveUpiSettings}
              submitLabel="Save"
              className="max-w-lg space-y-4"
            >
              <Field
                label="Business UPI ID"
                hint="From PhonePe, Google Pay or Paytm for Business: UPI apps may block links to a personal UPI ID. Leave blank to turn this off."
              >
                <input
                  name="upiId"
                  defaultValue={upiId ?? ""}
                  placeholder="ironparadise@ybl"
                  autoComplete="off"
                  autoCapitalize="none"
                  className={inputClass}
                />
              </Field>
              <Field label="Name shown in UPI apps">
                <input
                  name="upiName"
                  maxLength={60}
                  defaultValue={upiName ?? ""}
                  placeholder="Iron Paradise"
                  className={inputClass}
                />
              </Field>
            </ActionForm>
            {upiId && (
              <p className="mt-4 text-sm">
                <a
                  href={upiLink({
                    upiId,
                    name: upiName ?? "",
                    amountPaise: 100,
                    note: "Test from the gym app",
                  })}
                  className="font-medium underline decoration-line underline-offset-4 hover:decoration-ink"
                >
                  Try ₹1
                </a>{" "}
                <span className="text-muted">
                  on your phone: it should open your UPI app with ₹1 to this ID.
                </span>
              </p>
            )}
          </Row>
        </li>
      </ul>
    </section>
  );
}

export function PriceListsSection({
  data,
  plans,
}: {
  data: PriceListsData;
  plans: Plan[];
}) {
  const { lists, counts, unlisted, cardioPaise } = data;
  const offered = plans.filter((plan) => plan.isActive);
  const noList = counts.get(null) ?? 0;

  return (
    <section>
      <h2 className="px-1 section-title">Price lists</h2>
      <p className="mt-1 px-1 text-sm text-muted">
        What each plan costs. Each member is on one list, and their monthly fee
        is its 1-month price.
        {noList > 0 &&
          ` ${noList} current ${noList === 1 ? "member is" : "members are"} on no list yet.`}
      </p>

      <ul className="mt-3 list-card">
        {lists.map((list) => {
          const members = counts.get(list.id) ?? 0;
          const plain = list.monthlyPaise
            ? (unlisted.get(list.monthlyPaise)?.length ?? 0)
            : 0;
          const withCardio = list.monthlyPaise
            ? (unlisted.get(list.monthlyPaise + cardioPaise)?.length ?? 0)
            : 0;
          return (
            <li key={list.id} className="list-row">
              <Row
                title={list.name}
                detail={`${priceSummary(list)} · ${members} ${members === 1 ? "member" : "members"}`}
                badge={list.isActive ? undefined : "Not offered"}
              >
                <ActionForm
                  action={savePriceList}
                  submitLabel="Save list"
                  className="space-y-4"
                >
                  <input type="hidden" name="priceListId" value={list.id} />
                  <PriceListFields list={list} plans={offered} />
                  <Checkbox
                    name="isActive"
                    label="Offered"
                    defaultChecked={list.isActive}
                  />
                </ActionForm>

                {list.monthlyPaise !== null &&
                  (plain > 0 || withCardio > 0) && (
                    <div className="mt-6 space-y-3 border-t border-line pt-5">
                      <p className="text-sm text-muted">
                        Members on no list yet who pay this list&apos;s price.
                        Their fees stay the same.
                      </p>
                      {plain > 0 && (
                        <ActionForm
                          action={assignPriceList}
                          submitLabel={`Add the ${plain} on ${formatPaise(list.monthlyPaise)} a month`}
                          variant="outline-dark"
                        >
                          <input
                            type="hidden"
                            name="priceListId"
                            value={list.id}
                          />
                        </ActionForm>
                      )}
                      {withCardio > 0 && (
                        <ActionForm
                          action={assignPriceList}
                          submitLabel={`Add the ${withCardio} on ${formatPaise(list.monthlyPaise + cardioPaise)}, with cardio`}
                          variant="outline-dark"
                        >
                          <input
                            type="hidden"
                            name="priceListId"
                            value={list.id}
                          />
                          <input type="hidden" name="cardio" value="on" />
                        </ActionForm>
                      )}
                    </div>
                  )}
              </Row>
            </li>
          );
        })}
        <li className="list-row">
          <Row
            title="Cardio"
            detail={`${formatPaise(cardioPaise)} a month extra, on any plan`}
          >
            <ActionForm
              action={saveCardioPrice}
              submitLabel="Save"
              className="max-w-xs space-y-4"
            >
              <Field
                label="Cardio, a month (₹)"
                hint="Members with cardio pay this on top, for every month."
              >
                <input
                  name="cardio"
                  inputMode="decimal"
                  required
                  defaultValue={paiseToInput(cardioPaise)}
                  className={inputClass}
                />
              </Field>
            </ActionForm>
          </Row>
        </li>
        <AddRow label="New price list">
          <ActionForm
            action={savePriceList}
            submitLabel="Create list"
            success="List added."
            className="space-y-4"
          >
            <input type="hidden" name="priceListId" value="" />
            <PriceListFields list={null} plans={offered} />
          </ActionForm>
        </AddRow>
      </ul>
    </section>
  );
}

function PriceListFields({
  list,
  plans,
}: {
  list: PriceList | null;
  plans: Plan[];
}) {
  const priceOf = (planId: string) =>
    list?.prices.find((price) => price.planId === planId)?.pricePaise;
  return (
    <>
      <Field label="Name">
        <input
          name="name"
          required
          maxLength={60}
          defaultValue={list?.name ?? ""}
          placeholder="₹600 a month"
          className={inputClass}
        />
      </Field>
      {plans.length === 0 ? (
        <p className="callout text-sm">Add a plan first.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {plans.map((plan) => {
            const price = priceOf(plan.id);
            return (
              <Field
                key={plan.id}
                label={`${plan.name} (₹)`}
                hint={
                  plan.durationMonths === 1
                    ? "The monthly fee"
                    : monthsText(plan.durationMonths)
                }
              >
                <input
                  name={`price:${plan.id}`}
                  inputMode="decimal"
                  required={plan.durationMonths === 1}
                  defaultValue={price === undefined ? "" : paiseToInput(price)}
                  placeholder={
                    plan.durationMonths === 1 ? "600" : "Not on list"
                  }
                  className={inputClass}
                />
              </Field>
            );
          })}
        </div>
      )}
    </>
  );
}

/** "₹600 · 3 months ₹1,600 · 6 months ₹3,200". */
function priceSummary(list: PriceList): string {
  if (list.prices.length === 0) return "No prices";
  return list.prices
    .map((price) =>
      price.months === 1
        ? formatPaise(price.pricePaise)
        : `${monthsText(price.months)} ${formatPaise(price.pricePaise)}`,
    )
    .join(" · ");
}
