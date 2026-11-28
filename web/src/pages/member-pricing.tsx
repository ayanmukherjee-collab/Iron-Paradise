// The member page's Fee tab: which price list they are on (or a custom fee)
// and cardio. Their monthly fee follows the list (owner's decisions of
// 2026-11-28).
import { useState } from "react";
import { ActionForm } from "@/components/ui/action-form";
import { Field, inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { formatPaise, paiseToInput } from "@/lib/money";
import { setMemberPricing } from "../actions/prices";
import type { MemberDetail } from "../data/members";
import {
  getMemberPricing,
  getPaySettings,
  listPriceLists,
  type MemberPricing,
  type PriceList,
} from "../data/prices";
import { Loaded, useLoad } from "../data/use-load";

export function MemberPricingForm({ detail }: { detail: MemberDetail }) {
  const state = useLoad(async () => {
    const [pricing, lists, settings] = await Promise.all([
      getMemberPricing(detail.member.id),
      listPriceLists(),
      getPaySettings(),
    ]);
    return { pricing, lists, cardioPaise: settings.cardioPaise };
  }, [detail.member.id]);
  return (
    <Loaded state={state}>
      {({ pricing, lists, cardioPaise }) =>
        pricing ? (
          <PricingFields
            detail={detail}
            pricing={pricing}
            lists={lists.filter(
              (list) => list.isActive || list.id === pricing.priceListId,
            )}
            cardioPaise={cardioPaise}
          />
        ) : (
          <p className="text-sm text-muted">No current membership.</p>
        )
      }
    </Loaded>
  );
}

function PricingFields({
  detail,
  pricing,
  lists,
  cardioPaise,
}: {
  detail: MemberDetail;
  pricing: MemberPricing;
  lists: PriceList[];
  cardioPaise: number;
}) {
  const membership = detail.membership!;
  const [listId, setListId] = useState(pricing.priceListId ?? "");
  const [cardio, setCardio] = useState(pricing.cardio);
  const list = lists.find((entry) => entry.id === listId) ?? null;
  const monthly =
    list?.monthlyPaise != null
      ? list.monthlyPaise + (cardio ? cardioPaise : 0)
      : null;

  return (
    <>
      <ActionForm
        action={setMemberPricing}
        submitLabel="Save"
        className="max-w-lg space-y-4"
      >
        <input type="hidden" name="memberId" value={detail.member.id} />
        <input type="hidden" name="membershipId" value={membership.id} />
        <Field label="Price list">
          <select
            name="priceListId"
            value={listId}
            onChange={(event) => setListId(event.target.value)}
            className={inputClass}
          >
            {lists.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
                {entry.monthlyPaise !== null
                  ? ` · ${formatPaise(entry.monthlyPaise)} a month`
                  : ""}
              </option>
            ))}
            <option value="">Custom fee</option>
          </select>
        </Field>

        {list ? (
          <>
            <label className="flex min-h-12 items-center gap-3 text-base">
              <input
                type="checkbox"
                name="cardio"
                checked={cardio}
                onChange={(event) => setCardio(event.target.checked)}
                className="size-5 rounded accent-ink"
              />
              Cardio, {formatPaise(cardioPaise)} a month extra
            </label>
            <p className="text-sm text-muted" aria-live="polite">
              Monthly fee{" "}
              <strong className="text-ink">
                {monthly !== null ? formatPaise(monthly) : "not set"}
              </strong>
              {list.prices.length > 1 &&
                ` · ${list.prices
                  .filter((price) => price.months > 1)
                  .map(
                    (price) =>
                      `${price.months} months ${formatPaise(price.pricePaise + (cardio ? cardioPaise * price.months : 0))}`,
                  )
                  .join(" · ")}`}
            </p>
          </>
        ) : (
          <Field
            label="Monthly fee (₹)"
            hint="Plans cost this for every month. Use 0 for a free member."
          >
            <input
              name="fee"
              inputMode="decimal"
              required
              defaultValue={
                pricing.feePaise !== null ? paiseToInput(pricing.feePaise) : ""
              }
              className={inputClass}
            />
          </Field>
        )}
        <Field label="Reason (optional)">
          <input name="note" maxLength={200} className={inputClass} />
        </Field>
      </ActionForm>

      {membership.fees.length > 0 && (
        <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-sm font-semibold">Fee history</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {membership.fees.map((fee) => (
              <li key={fee.createdAt.toISOString()}>
                <strong>
                  {fee.feePaise === 0 ? "Free" : formatPaise(fee.feePaise)}
                </strong>{" "}
                from {formatDate(fee.effectiveFrom)}
                {fee.note && <span className="text-muted"> · {fee.note}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
