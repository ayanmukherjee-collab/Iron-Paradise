// What a number of months costs a member, and the choices their pay screen
// offers (owner's decisions of 2026-11-28). Pure, so the money rules can be
// tested on their own.
//
// A member is on a price list (a price for some plan lengths) or, without
// one, pays their own monthly fee for every month. Cardio adds so much a
// month to any plan. Owed months may be paid at plan prices, and payments
// always fill the oldest unpaid month first (ledger.ts), so paying for 7
// months while owing 4 clears the dues and pays 3 ahead.

import { formatPaise } from "@/lib/money";

/** The most months one payment can be for (record_payment's limit). */
export const maxPayMonths = 24;

export interface PlanPrice {
  planId: string;
  name: string;
  months: number;
  pricePaise: number;
}

/** A list's prices with the cardio add-on for every month of each plan. */
export function withCardio(
  prices: PlanPrice[],
  cardioPaise: number,
): PlanPrice[] {
  return prices.map((price) => ({
    ...price,
    pricePaise: price.pricePaise + cardioPaise * price.months,
  }));
}

/**
 * Prices for a member with no list: every plan at their monthly fee times
 * its length, no discount. A free member gets none.
 */
export function feePrices(
  plans: { id: string; name: string; durationMonths: number }[],
  feePaise: number,
): PlanPrice[] {
  if (feePaise <= 0) return [];
  return plans.map((plan) => ({
    planId: plan.id,
    name: plan.name,
    months: plan.durationMonths,
    pricePaise: feePaise * plan.durationMonths,
  }));
}

/** The 1-month price on a list: the monthly fee. Null when it has none. */
export function monthlyPrice(prices: PlanPrice[]): number | null {
  const month = prices
    .filter((price) => price.months === 1)
    .sort((a, b) => a.pricePaise - b.pricePaise)[0];
  return month?.pricePaise ?? null;
}

export interface Quote {
  months: number;
  pricePaise: number;
  /** The plans that make it up, longest first. */
  parts: PlanPrice[];
}

/**
 * The cheapest mix of plans that adds up to exactly `months`, e.g. 4 months
 * as 3 + 1. Null when no mix of the list's lengths makes that many.
 */
export function cheapestQuote(
  months: number,
  prices: PlanPrice[],
): Quote | null {
  if (months < 1 || months > maxPayMonths) return null;
  const best: (Quote | null)[] = [{ months: 0, pricePaise: 0, parts: [] }];
  for (let total = 1; total <= months; total++) {
    let found: Quote | null = null;
    for (const price of prices) {
      if (price.months < 1 || price.months > total) continue;
      const rest = best[total - price.months];
      if (!rest) continue;
      const pricePaise = rest.pricePaise + price.pricePaise;
      if (
        !found ||
        pricePaise < found.pricePaise ||
        (pricePaise === found.pricePaise &&
          rest.parts.length + 1 < found.parts.length)
      ) {
        found = {
          months: total,
          pricePaise,
          parts: [...rest.parts, price].sort((a, b) => b.months - a.months),
        };
      }
    }
    best[total] = found;
  }
  return best[months] ?? null;
}

export interface PayOption {
  /** "Clear dues", "Dues + 3 months", "3 months". */
  label: string;
  months: number;
  pricePaise: number;
  parts: PlanPrice[];
  /** Pays every owed month. */
  clearsDues: boolean;
}

/**
 * The choices a member's pay screen offers. Owing nothing: each plan length
 * on the list. Owing months: clearing them, clearing them plus each plan,
 * then each plan on its own (which pays the oldest owed months).
 */
export function payOptions(
  owedMonths: number,
  prices: PlanPrice[],
): PayOption[] {
  const lengths = [...new Set(prices.map((price) => price.months))]
    .filter((months) => months >= 1 && months <= maxPayMonths)
    .sort((a, b) => a - b);
  const option = (
    label: string,
    months: number,
    clearsDues: boolean,
  ): PayOption | null => {
    const quote = cheapestQuote(months, prices);
    return quote
      ? {
          label,
          months,
          pricePaise: quote.pricePaise,
          parts: quote.parts,
          clearsDues,
        }
      : null;
  };

  const options: (PayOption | null)[] = [];
  if (owedMonths > 0) {
    options.push(option("Clear dues", owedMonths, true));
    for (const months of lengths) {
      options.push(
        option(`Dues + ${monthsText(months)}`, owedMonths + months, true),
      );
    }
    for (const months of lengths) {
      if (months < owedMonths) {
        options.push(option(monthsText(months), months, false));
      }
    }
  } else {
    for (const months of lengths) {
      options.push(option(monthsText(months), months, false));
    }
  }
  return options.filter((choice): choice is PayOption => choice !== null);
}

export function monthsText(months: number): string {
  return `${months} ${months === 1 ? "month" : "months"}`;
}

/** "3 months + 1 month", the plans a quote is made of. */
export function partsText(parts: PlanPrice[]): string {
  return parts.map((part) => monthsText(part.months)).join(" + ");
}

/**
 * A price list as a drop-down shows it: its name, then its monthly price
 * unless the name already says it ("₹600 a month", as the lists are named).
 */
export function listLabel(
  name: string,
  monthlyPaise: number | null | undefined,
): string {
  if (monthlyPaise == null) return name;
  const price = formatPaise(monthlyPaise);
  return name.includes(price) ? name : `${name} · ${price} a month`;
}
