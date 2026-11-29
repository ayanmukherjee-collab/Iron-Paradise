"use client";

import { useState } from "react";
import { Field, inputClass } from "@/components/ui/field";
import { formatPaise, paiseToInput } from "@/lib/money";
import { listLabel } from "@/payments/pay-options";

/** A price list as the new-member form needs it. */
export interface PriceListChoice {
  id: string;
  name: string;
  /** The list's 1-month price: the monthly fee. */
  monthlyPaise: number;
}

/**
 * Start date and agreed monthly fee (brief §4.2). With price lists given,
 * picking one fills the fee in from its 1-month price (plus cardio); "Custom
 * fee" types it in, as before.
 */
export function NewMembershipFields({
  today,
  priceLists = [],
  cardioPaise = 0,
}: {
  today: string;
  priceLists?: PriceListChoice[];
  cardioPaise?: number;
}) {
  const [listId, setListId] = useState(priceLists[0]?.id ?? "");
  const [cardio, setCardio] = useState(false);
  const list = priceLists.find((entry) => entry.id === listId) ?? null;
  const fee = list ? list.monthlyPaise + (cardio ? cardioPaise : 0) : null;

  return (
    <>
      <Field
        label="Start date"
        hint="The day they joined. Their months start from their first payment."
      >
        <input
          name="startsOn"
          type="date"
          required
          defaultValue={today}
          className={inputClass}
        />
      </Field>
      {priceLists.length > 0 && (
        <Field label="Price list">
          <select
            name="priceListId"
            value={listId}
            onChange={(event) => setListId(event.target.value)}
            className={inputClass}
          >
            {priceLists.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {listLabel(entry.name, entry.monthlyPaise)}
              </option>
            ))}
            <option value="">Custom fee</option>
          </select>
        </Field>
      )}
      {list && fee !== null ? (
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
          <input type="hidden" name="fee" value={paiseToInput(fee)} />
          <p className="text-sm text-muted">
            Monthly fee <strong className="text-ink">{formatPaise(fee)}</strong>
          </p>
        </>
      ) : (
        <Field
          label="Agreed monthly fee (₹)"
          hint="What this person actually pays. Use 0 for a free member."
        >
          <input
            name="fee"
            inputMode="decimal"
            required
            placeholder="e.g. 600"
            className={inputClass}
          />
        </Field>
      )}
    </>
  );
}
