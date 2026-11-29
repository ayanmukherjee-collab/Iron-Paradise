import { describe, expect, it } from "vitest";
import {
  cheapestQuote,
  feePrices,
  listLabel,
  monthlyPrice,
  partsText,
  payOptions,
  withCardio,
  type PlanPrice,
} from "@/payments/pay-options";

const plan = (months: number, pricePaise: number): PlanPrice => ({
  planId: `plan-${months}`,
  name: `${months} months`,
  months,
  pricePaise,
});

// The gym's ₹600 list (owner, 2026-11-28).
const list600 = [plan(1, 60000), plan(3, 160000), plan(6, 320000)];

describe("cheapestQuote", () => {
  it("prices a plan length at the plan's price", () => {
    expect(cheapestQuote(3, list600)?.pricePaise).toBe(160000);
    expect(cheapestQuote(6, list600)?.pricePaise).toBe(320000);
  });

  it("makes other lengths from the cheapest mix of plans", () => {
    const four = cheapestQuote(4, list600)!;
    expect(four.pricePaise).toBe(220000);
    expect(partsText(four.parts)).toBe("3 months + 1 month");
    expect(cheapestQuote(7, list600)?.pricePaise).toBe(380000);
    expect(cheapestQuote(12, list600)?.pricePaise).toBe(640000);
  });

  it("prefers fewer plans when the price is the same", () => {
    const flat = [plan(1, 50000), plan(3, 150000)];
    expect(cheapestQuote(3, flat)?.parts).toHaveLength(1);
  });

  it("returns null for lengths no mix can make, or past 24 months", () => {
    expect(cheapestQuote(2, [plan(3, 150000)])).toBeNull();
    expect(cheapestQuote(25, list600)).toBeNull();
    expect(cheapestQuote(0, list600)).toBeNull();
  });
});

describe("cardio, no list and the monthly fee", () => {
  it("adds cardio for every month of a plan", () => {
    const cardio = withCardio(list600, 20000);
    expect(cardio.map((p) => p.pricePaise)).toEqual([80000, 220000, 440000]);
    expect(monthlyPrice(cardio)).toBe(80000);
  });

  it("charges a member with no list their fee for every month", () => {
    const prices = feePrices(
      [
        { id: "a", name: "Monthly", durationMonths: 1 },
        { id: "b", name: "Quarterly", durationMonths: 3 },
      ],
      55000,
    );
    expect(prices.map((p) => p.pricePaise)).toEqual([55000, 165000]);
    expect(feePrices([{ id: "a", name: "M", durationMonths: 1 }], 0)).toEqual(
      [],
    );
  });

  it("reads the monthly fee off the 1-month price", () => {
    expect(monthlyPrice(list600)).toBe(60000);
    expect(monthlyPrice([plan(3, 160000)])).toBeNull();
  });
});

describe("payOptions", () => {
  it("offers each plan when nothing is owed", () => {
    expect(
      payOptions(0, list600).map((o) => `${o.label} ${o.pricePaise}`),
    ).toEqual(["1 month 60000", "3 months 160000", "6 months 320000"]);
  });

  it("offers clearing the dues, dues plus each plan, then smaller plans", () => {
    const options = payOptions(4, list600);
    expect(
      options.map((o) => `${o.label} ${o.months} ${o.pricePaise}`),
    ).toEqual([
      "Clear dues 4 220000",
      "Dues + 1 month 5 280000",
      "Dues + 3 months 7 380000",
      "Dues + 6 months 10 540000",
      "1 month 1 60000",
      "3 months 3 160000",
    ]);
    expect(options.filter((o) => o.clearsDues)).toHaveLength(4);
  });

  it("leaves out choices longer than 24 months", () => {
    const options = payOptions(20, list600);
    expect(options.every((o) => o.months <= 24)).toBe(true);
    expect(options.map((o) => o.label)).not.toContain("Dues + 6 months");
  });

  it("offers nothing without prices", () => {
    expect(payOptions(2, [])).toEqual([]);
  });
});

describe("listLabel", () => {
  it("doesn't repeat a price the list's name already says", () => {
    expect(listLabel("₹600 a month", 60000)).toBe("₹600 a month");
  });

  it("adds the monthly price to any other name", () => {
    expect(listLabel("Student", 50000)).toBe("Student · ₹500 a month");
  });

  it("shows just the name without a monthly price", () => {
    expect(listLabel("Couples", null)).toBe("Couples");
  });
});
