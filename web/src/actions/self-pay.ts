// Members paying in the app over UPI, and the desk confirming it (owner's
// decisions of 2026-11-28; supabase/migrations/20261202000300_upi_self_pay.sql).
import { z } from "zod";
import { formatPaise } from "@/lib/money";
import { amountRupees, paidOn } from "@/payments/schemas";
import { isUpiId } from "@/payments/upi";
import { dataOf, Refusal } from "../data/action";
import { rpc, table } from "../data/db";
import { guardedAction } from "../data/guarded";
import { getPaymentForm } from "../data/payments";

/** A member telling the desk they paid this much for this many months. */
export const submitPaymentClaim = guardedAction({
  permission: "self.view",
  input: z.object({
    months: z.coerce.number().int().min(1).max(24),
    amountPaise: z.coerce.number().int().min(1).max(10_000_000),
    utr: z
      .string()
      .trim()
      .optional()
      .transform((value) => value?.replace(/\s/g, "") || null)
      .refine(
        (value) => value === null || /^[0-9]{12}$/.test(value),
        "The UPI reference is 12 digits. Leave it blank if you can't find it.",
      ),
  }),
  run: async ({ months, amountPaise, utr }) => {
    await rpc("submit_payment_claim", {
      months,
      amount_paise: amountPaise,
      utr,
    });
    return {
      message: `Sent. The desk will confirm your ${formatPaise(amountPaise)} once they see it.`,
    };
  },
});

/** A member taking back their waiting claim, or clearing a turned-down one. */
export const withdrawPaymentClaim = guardedAction({
  permission: "self.view",
  input: z.object({ claimId: z.uuid() }),
  run: async ({ claimId }) => {
    dataOf(await table("payment_claims").delete().eq("id", claimId));
  },
});

/**
 * The desk confirming a claim once the money shows up: an ordinary UPI
 * payment from the member's oldest unpaid month, for the amount and day
 * actually received.
 */
export const confirmPaymentClaim = guardedAction({
  permission: "payments.record",
  input: z.object({
    claimId: z.uuid(),
    memberId: z.uuid(),
    amount: amountRupees,
    paidOn,
  }),
  run: async ({ claimId, memberId, amount, paidOn }) => {
    const form = await getPaymentForm(memberId);
    if (!form || form.rejoin) {
      throw new Refusal(
        "Their membership has ended since. Record this at the desk instead.",
      );
    }
    if (form.frozenSince) {
      throw new Refusal(
        "They're frozen now. Record this at the desk, which ends the freeze.",
      );
    }
    const first = form.periods[0];
    if (!first) throw new Refusal("They have nothing left to pay for.");
    await rpc("confirm_payment_claim", {
      claim: claimId,
      first_period: first.index,
      amount_paise: amount,
      paid_on: paidOn,
    });
    return { message: `Confirmed ${formatPaise(amount)}.` };
  },
});

export const rejectPaymentClaim = guardedAction({
  permission: "payments.record",
  input: z.object({
    claimId: z.uuid(),
    reason: z
      .string()
      .trim()
      .min(3, "Say why, so they know what to do")
      .max(200, "Keep it under 200 characters"),
  }),
  run: async ({ claimId, reason }) => {
    await rpc("reject_payment_claim", { claim: claimId, reason });
    return { message: "Turned down. They'll see why in the app." };
  },
});

/** The gym's business UPI ID; blank turns paying in the app off. */
export const saveUpiSettings = guardedAction({
  permission: "plans.edit",
  input: z.object({
    upiId: z
      .string()
      .trim()
      .transform((value) => value || null)
      .refine(
        (value) => value === null || isUpiId(value),
        "Enter the UPI ID like ironparadise@ybl",
      ),
    upiName: z
      .string()
      .trim()
      .max(60, "Keep the name under 60 characters")
      .transform((value) => value || null),
  }),
  run: async ({ upiId, upiName }) => {
    dataOf(
      await table("gym_settings")
        .update({ upi_id: upiId, upi_name: upiName })
        .eq("id", true),
    );
    return {
      message: upiId
        ? "Saved. Members can now pay in the app."
        : "Saved. Paying in the app is off.",
    };
  },
});
