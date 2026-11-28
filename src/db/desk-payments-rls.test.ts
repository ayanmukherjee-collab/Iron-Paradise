// Frozen and removed members paying at the desk
// (supabase/migrations/20261202000200_desk_payments.sql), checked against
// the real migrations as the signed-in people the app runs as.
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { addDays, todayAtGym } from "@/lib/dates";
import {
  createTestDatabase,
  type TestDatabase,
} from "@/db/testing/test-database";
import { rowsOf, withUserContext } from "@/db/user-context";

let t: TestDatabase;
let owner: string;
let manager: string;
let trainer: string;
const today = todayAtGym();

beforeAll(async () => {
  t = await createTestDatabase();
  owner = await t.createUser("owner");
  manager = await t.createUser("manager");
  trainer = await t.createUser("trainer");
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

/** A member at ₹600 who joined three months ago. */
async function member600(active = true) {
  const memberId = await t.createMember();
  await t.client.query(
    "update public.members set is_active = $1 where id = $2",
    [active, memberId],
  );
  const starts = addDays(today, -90);
  const result = await t.client.query<{ id: string }>(
    "insert into public.memberships (member_id, starts_on, ended_on) values ($1, $2, $3) returning id",
    [memberId, starts, active ? null : addDays(today, -30)],
  );
  const membershipId = result.rows[0].id;
  await t.client.query(
    "insert into public.membership_fees (membership_id, fee_paise, effective_from, set_by) values ($1, 60000, $2, $3)",
    [membershipId, starts, owner],
  );
  return { memberId, membershipId };
}

function recordPayment(
  userId: string,
  member: { memberId: string; membershipId: string },
  endFreeze: boolean,
) {
  return rows<{ id: string }>(
    userId,
    sql`select public.record_payment(${member.memberId}, ${member.membershipId}, 0::smallint, 1::smallint, 60000, 'cash', ${today}, null, null, null, ${endFreeze}) as id`,
  );
}

async function freezesOf(membershipId: string) {
  const result = await t.client.query<{
    starts_on: string;
    ends_on: string | null;
  }>(
    "select starts_on::text, ends_on::text from public.membership_freezes where membership_id = $1 order by starts_on",
    [membershipId],
  );
  return result.rows.map((row) => `${row.starts_on}..${row.ends_on ?? "open"}`);
}

describe("a frozen member paying at the desk", () => {
  it("ends the freeze holding them today, yesterday its last day", async () => {
    const someone = await member600();
    const started = addDays(today, -20);
    await t.client.query(
      "insert into public.membership_freezes (membership_id, starts_on, ends_on, created_by) values ($1, $2, null, $3)",
      [someone.membershipId, started, owner],
    );
    await recordPayment(manager, someone, true);
    expect(await freezesOf(someone.membershipId)).toEqual([
      `${started}..${addDays(today, -1)}`,
    ]);
  });

  it("keeps just today of a freeze that began today", async () => {
    const someone = await member600();
    await t.client.query(
      "insert into public.membership_freezes (membership_id, starts_on, ends_on, created_by) values ($1, $2, null, $3)",
      [someone.membershipId, today, owner],
    );
    await recordPayment(manager, someone, true);
    expect(await freezesOf(someone.membershipId)).toEqual([
      `${today}..${today}`,
    ]);
  });

  it("leaves freezes alone when not asked, and later freezes always", async () => {
    const someone = await member600();
    const later = addDays(today, 10);
    await t.client.query(
      "insert into public.membership_freezes (membership_id, starts_on, ends_on, created_by) values ($1, $2, $3, $4), ($1, $5, $6, $4)",
      [
        someone.membershipId,
        addDays(today, -5),
        addDays(today, 5),
        owner,
        later,
        addDays(today, 20),
      ],
    );
    await recordPayment(manager, someone, false);
    expect(await freezesOf(someone.membershipId)).toEqual([
      `${addDays(today, -5)}..${addDays(today, 5)}`,
      `${later}..${addDays(today, 20)}`,
    ]);
    await recordPayment(manager, someone, true);
    expect(await freezesOf(someone.membershipId)).toEqual([
      `${addDays(today, -5)}..${addDays(today, -1)}`,
      `${later}..${addDays(today, 20)}`,
    ]);
  });
});

describe("rejoin_and_pay", () => {
  function rejoin(
    userId: string,
    memberId: string,
    duesFrom: string | null,
    priceList: string | null = null,
  ) {
    return rows<{ result: { membershipId: string; paymentId: string } }>(
      userId,
      sql`select public.rejoin_and_pay(${memberId}, ${priceList}::uuid, true, 50000, 3::smallint, 150000, 'upi', ${today}, null, 'Back', ${duesFrom}::date) as result`,
    ).then((result) => result[0].result);
  }

  it("makes a removed member a member again, with the payment as the first", async () => {
    const away = await member600(false);
    const { membershipId, paymentId } = await rejoin(
      manager,
      away.memberId,
      null,
    );

    const member = await t.client.query<{ is_active: boolean }>(
      "select is_active from public.members where id = $1",
      [away.memberId],
    );
    expect(member.rows[0].is_active).toBe(true);
    const membership = await t.client.query<{
      starts_on: string;
      ended_on: string | null;
      cardio: boolean;
      due_changes: unknown[];
      billing_starts_on: string | null;
    }>(
      "select starts_on::text, ended_on::text, cardio, due_changes, billing_starts_on::text from public.memberships where id = $1",
      [membershipId],
    );
    expect(membership.rows[0]).toMatchObject({
      starts_on: today,
      ended_on: null,
      // Cardio needs a list.
      cardio: false,
      due_changes: [],
      billing_starts_on: today,
    });
    const payment = await t.client.query<{
      first_period: number;
      months: number;
      amount_paise: number;
    }>(
      "select first_period, months, amount_paise from public.payments where id = $1",
      [paymentId],
    );
    expect(payment.rows[0]).toEqual({
      first_period: 0,
      months: 3,
      amount_paise: 150000,
    });
    const fee = await t.client.query<{ fee_paise: number }>(
      "select fee_paise from public.membership_fees where membership_id = $1",
      [membershipId],
    );
    expect(fee.rows.map((row) => row.fee_paise)).toEqual([50000]);
  });

  it("starts the dues on the day staff pick, to charge missed months", async () => {
    const away = await member600(false);
    const from = addDays(today, -60);
    const { membershipId } = await rejoin(manager, away.memberId, from);
    const membership = await t.client.query<{
      starts_on: string;
      due_changes: unknown;
    }>(
      "select starts_on::text, due_changes from public.memberships where id = $1",
      [membershipId],
    );
    expect(membership.rows[0]).toEqual({
      starts_on: from,
      due_changes: [{ from_period: 0, due_on: from }],
    });
  });

  it("refuses a member who already has a membership", async () => {
    const here = await member600(true);
    expect(
      await rejectionMessage(rejoin(manager, here.memberId, null)),
    ).toMatch(/member already/);
  });

  it("is for the owner and managers only, and does all or nothing", async () => {
    const away = await member600(false);
    // RLS hides the member from a trainer's update, so it finds no one.
    expect(
      await rejectionMessage(rejoin(trainer, away.memberId, null)),
    ).toMatch(/no longer exists|row-level security|permission denied/);
    const member = await t.client.query<{ is_active: boolean }>(
      "select is_active from public.members where id = $1",
      [away.memberId],
    );
    expect(member.rows[0].is_active).toBe(false);
    const open = await t.client.query(
      "select 1 from public.memberships where member_id = $1 and ended_on is null",
      [away.memberId],
    );
    expect(open.rows).toHaveLength(0);
  });
});
