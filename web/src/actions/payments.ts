// Browser versions of src/payments/actions.ts.
import { z } from "zod";
import { todayAtGym } from "@/lib/dates";
import { describeRecordedPayment } from "@/payments/describe";
import {
  duesFrom,
  months,
  paymentDetails,
  period,
  voidReason,
} from "@/payments/schemas";
import { checkbox, feeRupees } from "@/members/schemas";
import { dataOf, Refusal } from "../data/action";
import { rpc, table } from "../data/db";
import { ledgerFor, moveDueDate } from "../data/due-dates";
import { guardedAction } from "../data/guarded";
import { getPaySettings, listPriceLists } from "../data/prices";

export const recordPayment = guardedAction({
  permission: "payments.record",
  input: z.object({
    memberId: z.uuid(),
    membershipId: z.uuid(),
    firstPeriod: period,
    months,
    ...paymentDetails,
    duesFrom,
    // A frozen member: the payment ends the freeze (see getPaymentForm).
    endFreeze: checkbox,
  }),
  run: async (input) => {
    const today = todayAtGym();
    // First payment only: dues start on the day staff picked. The database
    // refuses it if a payment already counts.
    const dueChanges = input.duesFrom
      ? (
          await moveDueDate(input.membershipId, input.duesFrom, today, {
            firstPayment: true,
          })
        ).changes
      : null;
    const paymentId = await rpc<string>("record_payment", {
      member_id: input.memberId,
      membership_id: input.membershipId,
      first_period: input.firstPeriod,
      months: input.months,
      amount_paise: input.amount,
      method: input.method,
      paid_on: input.paidOn,
      receipt_number: input.receiptNumber,
      note: input.note,
      new_due_changes: dueChanges,
      end_freeze: input.endFreeze,
    });
    const { ledger } = await ledgerFor(input.membershipId, today);
    return {
      message: describeRecordedPayment(ledger, paymentId, input.amount),
    };
  },
});

/**
 * A removed member paying at the desk: makes them a member again, on a
 * price list or a custom fee, with this as the first payment.
 */
export const rejoinAndPay = guardedAction({
  permission: "payments.record",
  input: z.object({
    memberId: z.uuid(),
    priceListId: z
      .string()
      .optional()
      .transform((value) => value || null)
      .pipe(z.uuid().nullable()),
    cardio: checkbox,
    fee: z
      .string()
      .optional()
      .transform((value) => value ?? ""),
    months,
    ...paymentDetails,
    duesFrom,
  }),
  run: async (input) => {
    let feePaise: number;
    if (input.priceListId) {
      const [lists, { cardioPaise }] = await Promise.all([
        listPriceLists(),
        getPaySettings(),
      ]);
      const list = lists.find((entry) => entry.id === input.priceListId);
      if (!list?.monthlyPaise) {
        throw new Refusal("That list has no monthly price. Pick another.");
      }
      feePaise = list.monthlyPaise + (input.cardio ? cardioPaise : 0);
    } else {
      const parsed = feeRupees.safeParse(input.fee);
      if (!parsed.success) {
        throw new Refusal(
          parsed.error.issues[0]?.message ?? "Enter the monthly fee",
        );
      }
      feePaise = parsed.data;
    }

    const { membershipId, paymentId } = await rpc<{
      membershipId: string;
      paymentId: string;
    }>("rejoin_and_pay", {
      target_member: input.memberId,
      price_list: input.priceListId,
      cardio: input.cardio,
      fee_paise: feePaise,
      months: input.months,
      amount_paise: input.amount,
      method: input.method,
      paid_on: input.paidOn,
      receipt_number: input.receiptNumber,
      note: input.note,
      dues_from: input.duesFrom,
    });
    const { ledger } = await ledgerFor(membershipId, todayAtGym());
    return {
      message: `Welcome back. ${describeRecordedPayment(ledger, paymentId, input.amount)}`,
    };
  },
});

export const voidPayment = guardedAction({
  permission: "payments.void",
  input: z.object({ paymentId: z.uuid(), reason: voidReason }),
  run: async ({ paymentId, reason }, viewer) => {
    const found = dataOf(
      await table("payments").select("id").eq("id", paymentId).maybeSingle(),
    );
    if (!found) throw new Refusal("That payment no longer exists.");
    dataOf(
      await table("payment_voids").insert({
        payment_id: paymentId,
        reason,
        voided_by: viewer.userId,
      }),
    );
    return { message: "Voided. It no longer counts towards any month." };
  },
});

export const correctPayment = guardedAction({
  permission: "payments.void",
  input: z.object({
    paymentId: z.uuid(),
    reason: voidReason,
    ...paymentDetails,
  }),
  run: async ({ paymentId, reason, ...details }) => {
    await rpc("correct_payment", {
      target_payment: paymentId,
      reason,
      amount_paise: details.amount,
      method: details.method,
      paid_on: details.paidOn,
      receipt_number: details.receiptNumber,
      note: details.note,
    });
    return { message: "Corrected. The old entry is voided and kept." };
  },
});
