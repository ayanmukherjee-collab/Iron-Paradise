// Price lists and who is on which
// (supabase/migrations/20261202000100_price_lists.sql), checked against the
// real migrations as the signed-in people the app runs as.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createTestDatabase,
  type TestDatabase,
} from "@/db/testing/test-database";
import { rowsOf, withUserContext } from "@/db/user-context";

let t: TestDatabase;
let owner: string;
let manager: string;
let trainer: string;
let memberUser: string;
let monthly: string;
let quarterly: string;

beforeAll(async () => {
  t = await createTestDatabase();
  owner = await t.createUser("owner");
  manager = await t.createUser("manager");
  trainer = await t.createUser("trainer");
  memberUser = await t.createUser("member");
  const plans = await t.client.query<{ id: string; duration_months: number }>(
    "insert into public.plans (name, duration_months) values ('Monthly', 1), ('Quarterly', 3) returning id, duration_months",
  );
  monthly = plans.rows.find((p) => p.duration_months === 1)!.id;
  quarterly = plans.rows.find((p) => p.duration_months === 3)!.id;
}, 60_000);

async function rejectionMessage(attempt: Promise<unknown>): Promise<string> {
  try {
    await attempt;
  } catch (error) {
    const cause = (error as { cause?: { message?: string } }).cause;
    return cause?.message ?? (error as Error).message;
  }
  throw new Error("Expected the query to be rejected, but it succeeded");
}

async function rows<T>(userId: string, query: ReturnType<typeof sql>) {
  return withUserContext(t.db, userId, async (tx) =>
    rowsOf<T>(await tx.execute(query)),
  );
}

function saveList(
  userId: string,
  target: string | null,
  name: string,
  prices: { plan_id: string; price_paise: number }[],
  feeChanges: unknown[] = [],
) {
  return rows<{ id: string }>(
    userId,
    sql`select public.save_price_list(${target}::uuid, ${name}, true, ${JSON.stringify(prices)}::jsonb, ${JSON.stringify(feeChanges)}::jsonb) as id`,
  ).then((result) => result[0].id);
}

/** A member at ₹600 from 6 Jan 2026, on no list. */
async function member600() {
  const memberId = await t.createMember();
  const result = await t.client.query<{ id: string }>(
    "insert into public.memberships (member_id, starts_on) values ($1, '2026-01-06') returning id",
    [memberId],
  );
  const membershipId = result.rows[0].id;
  await t.client.query(
    "insert into public.membership_fees (membership_id, fee_paise, effective_from, set_by) values ($1, 60000, '2026-01-06', $2)",
    [membershipId, owner],
  );
  return { memberId, membershipId };
}

async function feesOf(membershipId: string) {
  const result = await t.client.query<{
    fee_paise: number;
    effective_from: string;
  }>(
    "select fee_paise, effective_from::text from public.membership_fees where membership_id = $1 order by created_at",
    [membershipId],
  );
  return result.rows.map((row) => `${row.fee_paise} ${row.effective_from}`);
}

describe("the gym's three lists", () => {
  it("are there from the migration, without prices when no plans existed", async () => {
    const lists = await rows<{ name: string }>(
      owner,
      sql`select name from public.price_lists order by name`,
    );
    expect(lists.map((l) => l.name)).toEqual([
      "₹400 a month",
      "₹500 a month",
      "₹600 a month",
    ]);
  });
});

describe("save_price_list", () => {
  it("lets the owner create a list with its prices", async () => {
    const id = await saveList(owner, null, "Student", [
      { plan_id: monthly, price_paise: 40000 },
      { plan_id: quarterly, price_paise: 110000 },
    ]);
    const prices = await rows<{ price_paise: number }>(
      memberUser,
      sql`select price_paise from public.price_list_prices where price_list_id = ${id} order by price_paise`,
    );
    expect(prices.map((p) => p.price_paise)).toEqual([40000, 110000]);
  });

  it("needs a 1-month price", async () => {
    expect(
      await rejectionMessage(
        saveList(owner, null, "No monthly", [
          { plan_id: quarterly, price_paise: 150000 },
        ]),
      ),
    ).toMatch(/price for 1 month/);
  });

  it("is the owner's alone", async () => {
    for (const userId of [manager, trainer, memberUser]) {
      expect(
        await rejectionMessage(
          saveList(userId, null, `Not mine ${userId}`, [
            { plan_id: monthly, price_paise: 1 },
          ]),
        ),
      ).toMatch(/row-level security|permission denied/);
    }
  });

  it("replaces the prices and writes the fee changes for members on it", async () => {
    const id = await saveList(owner, null, "Standard", [
      { plan_id: monthly, price_paise: 60000 },
    ]);
    const someone = await member600();
    await t.client.query(
      "update public.memberships set price_list_id = $1 where id = $2",
      [id, someone.membershipId],
    );
    const elsewhere = await member600();
    await saveList(
      owner,
      id,
      "Standard",
      [
        { plan_id: monthly, price_paise: 65000 },
        { plan_id: quarterly, price_paise: 180000 },
      ],
      [
        {
          membership_id: someone.membershipId,
          fee_paise: 65000,
          effective_from: "2026-04-06",
        },
        // Not on this list: ignored.
        {
          membership_id: elsewhere.membershipId,
          fee_paise: 65000,
          effective_from: "2026-04-06",
        },
      ],
    );
    expect(await feesOf(someone.membershipId)).toEqual([
      "60000 2026-01-06",
      "65000 2026-04-06",
    ]);
    expect(await feesOf(elsewhere.membershipId)).toEqual(["60000 2026-01-06"]);
  });
});

describe("set_price_list and assign_price_list", () => {
  it("lets a manager put a member on a list, with cardio and a new fee", async () => {
    const id = await saveList(owner, null, "Cardio test", [
      { plan_id: monthly, price_paise: 60000 },
    ]);
    const someone = await member600();
    await rows(
      manager,
      sql`select public.set_price_list(${someone.memberId}, ${id}, true, 80000, '2026-04-06', 'Cardio from April')`,
    );
    const [membership] = await rows<{ price_list_id: string; cardio: boolean }>(
      owner,
      sql`select price_list_id, cardio from public.memberships where id = ${someone.membershipId}`,
    );
    expect(membership).toEqual({ price_list_id: id, cardio: true });
    expect(await feesOf(someone.membershipId)).toEqual([
      "60000 2026-01-06",
      "80000 2026-04-06",
    ]);
  });

  it("leaves the fee alone when none is given", async () => {
    const id = await saveList(owner, null, "Fee kept", [
      { plan_id: monthly, price_paise: 60000 },
    ]);
    const someone = await member600();
    await rows(
      manager,
      sql`select public.set_price_list(${someone.memberId}, ${id}, false, null, null, null)`,
    );
    expect(await feesOf(someone.membershipId)).toEqual(["60000 2026-01-06"]);
  });

  it("refuses trainers and members", async () => {
    const someone = await member600();
    for (const userId of [trainer, memberUser]) {
      const message = await rejectionMessage(
        rows(
          userId,
          sql`select public.set_price_list(${someone.memberId}, null, false, 1, '2026-04-06', null)`,
        ),
      );
      expect(message).toMatch(
        /no current membership|row-level security|permission denied/,
      );
    }
    expect(await feesOf(someone.membershipId)).toEqual(["60000 2026-01-06"]);
  });

  it("puts many members on a list at once, skipping ones already on a list", async () => {
    const first = await saveList(owner, null, "Bulk A", [
      { plan_id: monthly, price_paise: 60000 },
    ]);
    const second = await saveList(owner, null, "Bulk B", [
      { plan_id: monthly, price_paise: 60000 },
    ]);
    const a = await member600();
    const b = await member600();
    await t.client.query(
      "update public.memberships set price_list_id = $1 where id = $2",
      [second, b.membershipId],
    );
    const [{ n }] = await rows<{ n: number }>(
      owner,
      sql`select public.assign_price_list(${first}, false, array[${a.memberId}, ${b.memberId}]::uuid[]) as n`,
    );
    expect(n).toBe(1);
    const lists = await t.client.query<{ price_list_id: string }>(
      "select price_list_id from public.memberships where id = any($1) order by id = $2 desc",
      [[a.membershipId, b.membershipId], a.membershipId],
    );
    expect(lists.rows.map((r) => r.price_list_id)).toEqual([first, second]);
  });
});

describe("pay_settings", () => {
  it("gives any signed-in member the cardio price", async () => {
    const [settings] = await rows<{ settings: { cardioPaise: number } }>(
      memberUser,
      sql`select public.pay_settings() as settings`,
    );
    expect(settings.settings).toMatchObject({ cardioPaise: 20000 });
  });
});
