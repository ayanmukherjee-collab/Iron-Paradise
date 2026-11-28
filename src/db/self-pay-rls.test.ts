// Members telling the desk they paid over UPI, and the desk confirming it
// (supabase/migrations/20261202000300_upi_self_pay.sql), checked against the
// real migrations as the signed-in people the app runs as.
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

/** A member with an app account, at ₹600 since a month ago. */
async function signedInMember() {
  const userId = await t.createUser("member");
  const memberId = await t.createMember({ profileId: userId });
  const starts = addDays(today, -30);
  const result = await t.client.query<{ id: string }>(
    "insert into public.memberships (member_id, starts_on) values ($1, $2) returning id",
    [memberId, starts],
  );
  const membershipId = result.rows[0].id;
  await t.client.query(
    "insert into public.membership_fees (membership_id, fee_paise, effective_from, set_by) values ($1, 60000, $2, $3)",
    [membershipId, starts, owner],
  );
  return { userId, memberId, membershipId };
}

function submit(userId: string, utr: string | null = null, amount = 160000) {
  return rows<{ id: string }>(
    userId,
    sql`select public.submit_payment_claim(3::smallint, ${amount}, ${utr}) as id`,
  ).then((result) => result[0].id);
}

describe("submit_payment_claim", () => {
  it("records a member's claim for their own membership", async () => {
    const me = await signedInMember();
    const id = await submit(me.userId, "123456789012");
    const [claim] = await rows<{
      member_id: string;
      membership_id: string;
      months: number;
      amount_paise: number;
      utr: string;
      status: string;
    }>(
      me.userId,
      sql`select member_id, membership_id, months, amount_paise, utr, status from public.payment_claims where id = ${id}`,
    );
    expect(claim).toEqual({
      member_id: me.memberId,
      membership_id: me.membershipId,
      months: 3,
      amount_paise: 160000,
      utr: "123456789012",
      status: "pending",
    });
  });

  it("allows one waiting claim at a time", async () => {
    const me = await signedInMember();
    await submit(me.userId);
    expect(await rejectionMessage(submit(me.userId))).toMatch(/still checking/);
  });

  it("sends frozen and removed members to the desk", async () => {
    const frozen = await signedInMember();
    await t.client.query(
      "insert into public.membership_freezes (membership_id, starts_on, ends_on, created_by) values ($1, $2, null, $3)",
      [frozen.membershipId, addDays(today, -3), owner],
    );
    expect(await rejectionMessage(submit(frozen.userId))).toMatch(/on hold/);

    const removed = await signedInMember();
    await t.client.query(
      "update public.members set is_active = false where id = $1",
      [removed.memberId],
    );
    expect(await rejectionMessage(submit(removed.userId))).toMatch(
      /front desk/,
    );
  });

  it("refuses staff with no member record, and bad UTRs", async () => {
    expect(await rejectionMessage(submit(trainer))).toMatch(/Only members/);
    const me = await signedInMember();
    expect(await rejectionMessage(submit(me.userId, "12345"))).toMatch(
      /payment_claims_utr_check|check constraint/,
    );
  });
});

describe("who sees and changes claims", () => {
  it("shows a member only their own, and the owner and managers all", async () => {
    const a = await signedInMember();
    const b = await signedInMember();
    const claimA = await submit(a.userId);
    await submit(b.userId);
    const seenByA = await rows<{ id: string }>(
      a.userId,
      sql`select id from public.payment_claims`,
    );
    expect(seenByA.map((row) => row.id)).toEqual([claimA]);
    for (const userId of [owner, manager]) {
      const all = await rows<{ id: string }>(
        userId,
        sql`select id from public.payment_claims where member_id in (${a.memberId}, ${b.memberId})`,
      );
      expect(all).toHaveLength(2);
    }
    const seenByTrainer = await rows<{ id: string }>(
      trainer,
      sql`select id from public.payment_claims`,
    );
    expect(seenByTrainer).toEqual([]);
  });

  it("lets a member withdraw their own claim, and no one else's", async () => {
    const a = await signedInMember();
    const b = await signedInMember();
    const claimB = await submit(b.userId);
    await rows(
      a.userId,
      sql`delete from public.payment_claims where id = ${claimB}`,
    );
    expect(
      (
        await t.client.query(
          "select 1 from public.payment_claims where id = $1",
          [claimB],
        )
      ).rows,
    ).toHaveLength(1);
    await rows(
      b.userId,
      sql`delete from public.payment_claims where id = ${claimB}`,
    );
    expect(
      (
        await t.client.query(
          "select 1 from public.payment_claims where id = $1",
          [claimB],
        )
      ).rows,
    ).toHaveLength(0);
  });

  it("won't let a member mark their own claim confirmed or rejected", async () => {
    const me = await signedInMember();
    const id = await submit(me.userId);
    await rows(
      me.userId,
      sql`update public.payment_claims set status = 'rejected' where id = ${id}`,
    ).catch(() => undefined);
    const result = await t.client.query<{ status: string }>(
      "select status from public.payment_claims where id = $1",
      [id],
    );
    expect(result.rows[0].status).toBe("pending");
  });
});

describe("the desk deciding", () => {
  it("confirms a claim into one UPI payment and clears it", async () => {
    const me = await signedInMember();
    const id = await submit(me.userId, "123456789012");
    const [{ payment }] = await rows<{ payment: string }>(
      manager,
      sql`select public.confirm_payment_claim(${id}, 0::smallint, 150000, ${today}) as payment`,
    );
    const result = await t.client.query<{
      membership_id: string;
      first_period: number;
      months: number;
      amount_paise: number;
      method: string;
      receipt_number: string;
      recorded_by: string;
    }>(
      "select membership_id, first_period, months, amount_paise, method, receipt_number, recorded_by from public.payments where id = $1",
      [payment],
    );
    expect(result.rows[0]).toEqual({
      membership_id: me.membershipId,
      first_period: 0,
      months: 3,
      amount_paise: 150000,
      method: "upi",
      receipt_number: "123456789012",
      recorded_by: manager,
    });
    expect(
      (
        await t.client.query(
          "select 1 from public.payment_claims where id = $1",
          [id],
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      await rejectionMessage(
        rows(
          manager,
          sql`select public.confirm_payment_claim(${id}, 0::smallint, 150000, ${today})`,
        ),
      ),
    ).toMatch(/no longer waiting/);
  });

  it("rejects with a reason the member sees, cleared by their next claim", async () => {
    const me = await signedInMember();
    const id = await submit(me.userId);
    await rows(
      owner,
      sql`select public.reject_payment_claim(${id}, 'Nothing came in')`,
    );
    const [seen] = await rows<{ status: string; reject_reason: string }>(
      me.userId,
      sql`select status, reject_reason from public.payment_claims where id = ${id}`,
    );
    expect(seen).toEqual({
      status: "rejected",
      reject_reason: "Nothing came in",
    });
    const next = await submit(me.userId);
    const mine = await rows<{ id: string }>(
      me.userId,
      sql`select id from public.payment_claims`,
    );
    expect(mine.map((row) => row.id)).toEqual([next]);
  });

  it("is for the owner and managers only", async () => {
    const me = await signedInMember();
    const id = await submit(me.userId);
    for (const userId of [trainer, me.userId]) {
      await expect(
        rows(
          userId,
          sql`select public.confirm_payment_claim(${id}, 0::smallint, 160000, ${today})`,
        ),
      ).rejects.toThrow();
      await expect(
        rows(userId, sql`select public.reject_payment_claim(${id}, 'No')`),
      ).rejects.toThrow();
    }
    const payments = await t.client.query(
      "select 1 from public.payments where membership_id = $1",
      [me.membershipId],
    );
    expect(payments.rows).toHaveLength(0);
  });
});

describe("pay_settings", () => {
  it("gives members the gym's UPI ID once the owner sets it", async () => {
    const me = await signedInMember();
    await rows(
      owner,
      sql`update public.gym_settings set upi_id = 'ironparadise@ybl', upi_name = 'Iron Paradise'`,
    );
    const [{ settings }] = await rows<{
      settings: { upiId: string; upiName: string; cardioPaise: number };
    }>(me.userId, sql`select public.pay_settings() as settings`);
    expect(settings).toEqual({
      cardioPaise: 20000,
      upiId: "ironparadise@ybl",
      upiName: "Iron Paradise",
    });
  });

  it("refuses a malformed UPI ID, and anyone but the owner", async () => {
    expect(
      await rejectionMessage(
        rows(
          owner,
          sql`update public.gym_settings set upi_id = 'not a upi id'`,
        ),
      ),
    ).toMatch(/check constraint|gym_settings_upi_id_check/);
    await rows(
      manager,
      sql`update public.gym_settings set upi_id = 'someone@ybl'`,
    ).catch(() => undefined);
    const result = await t.client.query<{ upi_id: string }>(
      "select upi_id from public.gym_settings",
    );
    expect(result.rows[0].upi_id).toBe("ironparadise@ybl");
  });
});
