// Price lists and what a member pays for a number of months (owner's
// decisions of 2026-11-28; supabase/migrations/20261202000100_price_lists.sql).
import { todayAtGym } from "@/lib/dates";
import { feeOn } from "@/members/billing";
import type { PriceListChoice } from "@/members/components/new-membership-fields";
import {
  feePrices,
  monthlyPrice,
  withCardio,
  type PlanPrice,
} from "@/payments/pay-options";
import { dataOf } from "./action";
import { allRows, rpc, table } from "./db";
import { loadFacts, membershipColumns, type MembershipRow } from "./ledgers";
import { listPlans } from "./members";

export interface PriceList {
  id: string;
  name: string;
  isActive: boolean;
  /** Offered plans only, shortest first. */
  prices: PlanPrice[];
  /** The 1-month price; null if the list has none. */
  monthlyPaise: number | null;
}

interface PriceListRow {
  id: string;
  name: string;
  isActive: boolean;
  price_list_prices: {
    price_paise: number;
    plans: {
      id: string;
      name: string;
      duration_months: number;
      is_active: boolean;
    } | null;
  }[];
}

function toPriceList(row: PriceListRow): PriceList {
  const prices = row.price_list_prices
    .filter((price) => price.plans?.is_active)
    .map((price) => ({
      planId: price.plans!.id,
      name: price.plans!.name,
      months: price.plans!.duration_months,
      pricePaise: price.price_paise,
    }))
    .sort((a, b) => a.months - b.months || a.name.localeCompare(b.name));
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive,
    prices,
    monthlyPaise: monthlyPrice(prices),
  };
}

const priceListColumns =
  "id, name, isActive:is_active, price_list_prices(price_paise, plans(id, name, duration_months, is_active))";

/** Every list, offered ones first. */
export async function listPriceLists(): Promise<PriceList[]> {
  const rows = dataOf(
    await table("price_lists")
      .select(priceListColumns)
      .order("is_active", { ascending: false })
      .order("name"),
  ) as PriceListRow[];
  return rows.map(toPriceList);
}

/** How many current memberships are on each list (staff only). */
export async function priceListCounts(): Promise<Map<string | null, number>> {
  const rows = (await allRows(() =>
    table("memberships")
      .select("id, priceListId:price_list_id")
      .is("ended_on", null)
      .order("id"),
  )) as { id: string; priceListId: string | null }[];
  const counts = new Map<string | null, number>();
  for (const row of rows) {
    counts.set(row.priceListId, (counts.get(row.priceListId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Active members on no list, grouped by their monthly fee today: who a list
 * can take in one go during the first setup (staff only).
 */
export async function unlistedMembersByFee(): Promise<Map<number, string[]>> {
  const rows = (await allRows(() =>
    table("memberships")
      .select(`${membershipColumns}, members!inner(is_active)`)
      .is("ended_on", null)
      .is("price_list_id", null)
      .eq("members.is_active", true)
      .order("id"),
  )) as MembershipRow[];
  const facts = await loadFacts(rows, true);
  const today = todayAtGym();
  const byFee = new Map<number, string[]>();
  for (const row of rows) {
    const fees = facts.get(row.id)?.fees;
    const fee = fees ? feeOn(fees, today) : null;
    if (fee === null || fee === 0) continue;
    byFee.set(fee, [...(byFee.get(fee) ?? []), row.memberId]);
  }
  return byFee;
}

/** Offered lists with a monthly price, for the new-member form. */
export async function getPriceListChoices(): Promise<{
  lists: PriceListChoice[];
  cardioPaise: number;
}> {
  const [lists, { cardioPaise }] = await Promise.all([
    listPriceLists(),
    getPaySettings(),
  ]);
  return {
    lists: lists.flatMap((list) =>
      list.isActive && list.monthlyPaise !== null
        ? [{ id: list.id, name: list.name, monthlyPaise: list.monthlyPaise }]
        : [],
    ),
    cardioPaise,
  };
}

export interface PaySettings {
  cardioPaise: number;
  /** The gym's business UPI ID; null until the owner sets it. */
  upiId: string | null;
  upiName: string | null;
}

/** Readable by any signed-in member (pay_settings is security definer). */
export async function getPaySettings(): Promise<PaySettings> {
  const settings = await rpc<Partial<PaySettings> | null>("pay_settings");
  return {
    cardioPaise: settings?.cardioPaise ?? 0,
    upiId: settings?.upiId ?? null,
    upiName: settings?.upiName ?? null,
  };
}

export interface MemberPricing {
  membershipId: string;
  priceListId: string | null;
  listName: string | null;
  cardio: boolean;
  cardioPaise: number;
  /** Their monthly fee today (the ledger's), null when not set. */
  feePaise: number | null;
  /**
   * What each plan costs them: their list with cardio, or, with no list,
   * their fee for every month. Empty for a free member.
   */
  prices: PlanPrice[];
}

/**
 * What a member pays, read from their current membership. Staff may read
 * anyone's; a member, through RLS, only their own. Null without a current
 * membership.
 */
export async function getMemberPricing(
  memberId: string,
): Promise<MemberPricing | null> {
  const membership = dataOf(
    await table("memberships")
      .select("id, priceListId:price_list_id, cardio")
      .eq("member_id", memberId)
      .is("ended_on", null)
      .maybeSingle(),
  ) as { id: string; priceListId: string | null; cardio: boolean } | null;
  if (!membership) return null;

  type FeeRow = { feePaise: number; effectiveFrom: string; createdAt: string };
  const [fees, list, plans, settings] = await Promise.all([
    table("membership_fees")
      .select(
        "feePaise:fee_paise, effectiveFrom:effective_from, createdAt:created_at",
      )
      .eq("membership_id", membership.id)
      .then(dataOf<FeeRow[]>) as Promise<FeeRow[]>,
    membership.priceListId
      ? table("price_lists")
          .select(priceListColumns)
          .eq("id", membership.priceListId)
          .maybeSingle()
          .then(dataOf<PriceListRow | null>)
      : Promise.resolve(null),
    listPlans(true),
    getPaySettings(),
  ]);

  const feePaise = feeOn(
    fees.map((fee) => ({
      feePaise: fee.feePaise,
      effectiveFrom: fee.effectiveFrom,
      createdAt: new Date(fee.createdAt),
    })),
    todayAtGym(),
  );
  const priceList = list ? toPriceList(list) : null;
  const prices =
    feePaise === 0
      ? []
      : priceList && priceList.prices.length > 0
        ? membership.cardio
          ? withCardio(priceList.prices, settings.cardioPaise)
          : priceList.prices
        : feePrices(plans, feePaise ?? 0);

  return {
    membershipId: membership.id,
    priceListId: membership.priceListId,
    listName: priceList?.name ?? null,
    cardio: membership.cardio,
    cardioPaise: settings.cardioPaise,
    feePaise,
    prices,
  };
}
