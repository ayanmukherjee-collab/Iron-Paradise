// Price lists, who is on which, and the cardio add-on (owner's decisions of
// 2026-11-28; supabase/migrations/20261202000100_price_lists.sql).
//
// A member's monthly fee is their list's 1-month price, plus cardio if they
// have it. Whenever one of those changes, the fee rows are written here,
// from the month each member is in now (feeChangeEffectiveFrom), as a fee
// edit always has been.
import { z } from "zod";
import { formatDate, todayAtGym, type IsoDate } from "@/lib/dates";
import { formatPaise, parseRupees } from "@/lib/money";
import { feeChangeEffectiveFrom, feeOn } from "@/members/billing";
import { checkbox, feeRupees, optionalNote } from "@/members/schemas";
import { dataOf, Refusal } from "../data/action";
import { allRows, rpc, table } from "../data/db";
import { guardedAction } from "../data/guarded";
import {
  loadFacts,
  membershipColumns,
  membershipRow,
  type MembershipRow,
} from "../data/ledgers";
import { listPlans } from "../data/members";
import {
  getPaySettings,
  listPriceLists,
  unlistedMembersByFee,
} from "../data/prices";

const optionalId = z
  .string()
  .optional()
  .transform((value) => value || null)
  .pipe(z.uuid().nullable());

interface FeeChange {
  membership_id: string;
  fee_paise: number;
  effective_from: IsoDate;
}

type PricedRow = MembershipRow & { cardio: boolean };

/**
 * New fee rows for these open memberships, from the month each member is in
 * now; members whose fee wouldn't change are left out.
 */
async function feeChanges(
  rows: PricedRow[],
  feeFor: (row: PricedRow) => number,
): Promise<FeeChange[]> {
  if (rows.length === 0) return [];
  const facts = await loadFacts(rows, true);
  const today = todayAtGym();
  return rows.flatMap((row) => {
    const fact = facts.get(row.id)!;
    const fee = feeFor(row);
    if (fact.fees && feeOn(fact.fees, today) === fee) return [];
    return [
      {
        membership_id: row.id,
        fee_paise: fee,
        effective_from: feeChangeEffectiveFrom(fact, today),
      },
    ];
  });
}

/** Open memberships on a list, with cardio. */
async function membershipsOn(priceListId: string): Promise<PricedRow[]> {
  return (await allRows(() =>
    table("memberships")
      .select(`${membershipColumns}, cardio`)
      .eq("price_list_id", priceListId)
      .is("ended_on", null)
      .order("id"),
  )) as PricedRow[];
}

function membersText(count: number): string {
  return `${count} ${count === 1 ? "member's" : "members'"}`;
}

export const savePriceList = guardedAction({
  permission: "plans.edit",
  // One "price:<plan id>" field per plan; blank leaves it off the list.
  input: z
    .object({
      priceListId: optionalId,
      name: z
        .string()
        .trim()
        .min(1, "Name the list")
        .max(60, "Keep the name under 60 characters"),
      isActive: checkbox,
    })
    .catchall(z.string()),
  run: async (input) => {
    const plans = await listPlans();
    const prices: { plan_id: string; price_paise: number }[] = [];
    for (const plan of plans) {
      const typed = String(input[`price:${plan.id}`] ?? "").trim();
      if (!typed) continue;
      const paise = parseRupees(typed);
      if (paise === null) {
        throw new Refusal(`Enter the ${plan.name} price in rupees, e.g. 1600.`);
      }
      prices.push({ plan_id: plan.id, price_paise: paise });
    }
    const monthly = prices.find(
      (price) =>
        plans.find((plan) => plan.id === price.plan_id)?.durationMonths === 1,
    );
    if (!monthly) {
      throw new Refusal("Give the list a 1-month price: it's the monthly fee.");
    }

    // Members on the list pay its new monthly price from this month.
    const changes = input.priceListId
      ? await (async () => {
          const { cardioPaise } = await getPaySettings();
          return feeChanges(
            await membershipsOn(input.priceListId!),
            (row) => monthly.price_paise + (row.cardio ? cardioPaise : 0),
          );
        })()
      : [];

    await rpc("save_price_list", {
      target: input.priceListId,
      name: input.name,
      is_active: input.isActive || !input.priceListId,
      prices,
      fee_changes: changes,
    });
    return {
      message: changes.length
        ? `Saved. ${membersText(changes.length)} monthly fee changes from this month.`
        : "Saved.",
    };
  },
});

/**
 * Puts every current member paying exactly the list's monthly price (with or
 * without cardio) and on no list yet onto it. Their fees don't change.
 */
export const assignPriceList = guardedAction({
  permission: "plans.edit",
  input: z.object({ priceListId: z.uuid(), cardio: checkbox }),
  run: async ({ priceListId, cardio }) => {
    const [lists, { cardioPaise }] = await Promise.all([
      listPriceLists(),
      getPaySettings(),
    ]);
    const list = lists.find((entry) => entry.id === priceListId);
    if (!list?.monthlyPaise)
      throw new Refusal("That list has no monthly price.");
    const target = list.monthlyPaise + (cardio ? cardioPaise : 0);
    const memberIds = (await unlistedMembersByFee()).get(target) ?? [];
    if (memberIds.length === 0) {
      return { message: `Nobody on ${formatPaise(target)} a month is left.` };
    }
    const added = await rpc<number>("assign_price_list", {
      price_list: priceListId,
      cardio,
      member_ids: memberIds,
    });
    return {
      message: `Added ${added} ${added === 1 ? "member" : "members"} to ${list.name}${cardio ? " with cardio" : ""}.`,
    };
  },
});

/** A member's list (or a custom fee) and cardio. */
export const setMemberPricing = guardedAction({
  permission: "memberships.edit",
  input: z.object({
    memberId: z.uuid(),
    membershipId: z.uuid(),
    priceListId: optionalId,
    cardio: checkbox,
    fee: z
      .string()
      .optional()
      .transform((value) => value ?? ""),
    note: optionalNote,
  }),
  run: async ({ memberId, membershipId, priceListId, cardio, fee, note }) => {
    const row = await membershipRow(membershipId);
    if (!row || row.endedOn) {
      throw new Refusal(
        "This membership has ended. Reactivate the member first.",
      );
    }

    let newFee: number;
    if (priceListId) {
      const [lists, { cardioPaise }] = await Promise.all([
        listPriceLists(),
        getPaySettings(),
      ]);
      const list = lists.find((entry) => entry.id === priceListId);
      if (!list?.monthlyPaise) {
        throw new Refusal("That list has no monthly price. Pick another.");
      }
      newFee = list.monthlyPaise + (cardio ? cardioPaise : 0);
    } else {
      const parsed = feeRupees.safeParse(fee);
      if (!parsed.success) {
        throw new Refusal(
          parsed.error.issues[0]?.message ?? "Enter the monthly fee",
        );
      }
      newFee = parsed.data;
    }

    const facts = (await loadFacts([row], true)).get(row.id)!;
    const today = todayAtGym();
    const changed = !facts.fees || feeOn(facts.fees, today) !== newFee;
    const from = feeChangeEffectiveFrom(facts, today);
    await rpc("set_price_list", {
      target_member: memberId,
      price_list: priceListId,
      cardio: priceListId ? cardio : false,
      fee_paise: changed ? newFee : null,
      effective_from: from,
      note,
    });
    return {
      message: changed
        ? `Saved. ${formatPaise(newFee)} a month from ${formatDate(from)}.`
        : "Saved.",
    };
  },
});

/** The cardio add-on's monthly price; cardio members' fees follow it. */
export const saveCardioPrice = guardedAction({
  permission: "plans.edit",
  input: z.object({ cardio: feeRupees }),
  run: async ({ cardio }, viewer) => {
    const lists = await listPriceLists();
    const rows = (await allRows(() =>
      table("memberships")
        .select(`${membershipColumns}, cardio, priceListId:price_list_id`)
        .eq("cardio", true)
        .not("price_list_id", "is", null)
        .is("ended_on", null)
        .order("id"),
    )) as (PricedRow & { priceListId: string })[];
    const monthly = new Map(lists.map((list) => [list.id, list.monthlyPaise]));
    const onLists = rows.filter((row) => monthly.get(row.priceListId));
    const listOf = new Map(onLists.map((row) => [row.id, row.priceListId]));
    const changes = await feeChanges(
      onLists,
      (row) => monthly.get(listOf.get(row.id)!)! + cardio,
    );

    dataOf(
      await table("gym_settings")
        .update({ cardio_paise: cardio })
        .eq("id", true),
    );
    if (changes.length) {
      dataOf(
        await table("membership_fees").insert(
          changes.map((change) => ({
            ...change,
            note: "Cardio price",
            set_by: viewer.userId,
          })),
        ),
      );
    }
    return {
      message: changes.length
        ? `Saved. ${membersText(changes.length)} monthly fee changes from this month.`
        : "Saved.",
    };
  },
});
