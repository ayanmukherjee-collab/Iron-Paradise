// Changing which Google account a member signs in with
// (supabase/migrations/20261201000100_member_accounts.sql).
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

/** A Google sign-in: the auth trigger makes the profile (and may link). */
async function signIn(email: string, provider = "google"): Promise<string> {
  const id = crypto.randomUUID();
  await t.client.query(
    "insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3, $4)",
    [id, email, { full_name: email }, { provider, providers: [provider] }],
  );
  return id;
}

async function setAccount(
  userId: string,
  memberId: string,
  email: string | null,
): Promise<string> {
  const result = await withUserContext(t.db, userId, (tx) =>
    tx.execute(
      sql`select public.set_member_account(${memberId}, ${email}) as outcome`,
    ),
  );
  return rowsOf<{ outcome: string }>(result)[0].outcome;
}

async function memberRow(memberId: string) {
  const result = await t.client.query<{
    profile_id: string | null;
    pending_email: string | null;
  }>("select profile_id, pending_email from public.members where id = $1", [
    memberId,
  ]);
  return result.rows[0];
}

async function roleOf(profileId: string): Promise<string> {
  const result = await t.client.query<{ role: string }>(
    "select role from public.profiles where id = $1",
    [profileId],
  );
  return result.rows[0].role;
}

describe("setting a member's account by email", () => {
  it("links a guest who already signed in, matching Gmail loosely", async () => {
    const guest = await signIn("rahul.sharma@gmail.com");
    const memberId = await t.createMember({ name: "Rahul" });
    await withUserContext(t.db, manager, (tx) =>
      tx.execute(
        sql`select public.issue_claim_token(${memberId}, ${"r".repeat(43)})`,
      ),
    );

    expect(
      await setAccount(manager, memberId, " RahulSharma+gym@Gmail.com "),
    ).toBe("linked");

    expect(await memberRow(memberId)).toEqual({
      profile_id: guest,
      pending_email: null,
    });
    expect(await roleOf(guest)).toBe("member");
    const open = await t.client.query(
      "select 1 from public.claim_tokens where member_id = $1 and used_at is null and revoked_at is null",
      [memberId],
    );
    expect(open.rows).toEqual([]);
  });

  it("swaps the account, sending the old one back to the guests", async () => {
    const first = await signIn("first@example.com");
    const second = await signIn("second@example.com");
    const memberId = await t.createMember({ name: "Swap" });

    await setAccount(owner, memberId, "first@example.com");
    expect(await setAccount(owner, memberId, "second@example.com")).toBe(
      "linked",
    );

    expect((await memberRow(memberId)).profile_id).toBe(second);
    expect(await roleOf(first)).toBe("guest");
    expect(await roleOf(second)).toBe("member");

    // The freed account can go to someone else.
    const other = await t.createMember({ name: "Other" });
    expect(await setAccount(owner, other, "first@example.com")).toBe("linked");
    expect(await roleOf(first)).toBe("member");
  });

  it("waits for an email nobody has signed in with, then links at sign-in", async () => {
    const memberId = await t.createMember({ name: "Later" });

    expect(await setAccount(manager, memberId, "Priya.K@gmail.com")).toBe(
      "waiting",
    );
    expect(await memberRow(memberId)).toEqual({
      profile_id: null,
      pending_email: "priya.k@gmail.com",
    });

    const priya = await signIn("priyak@gmail.com");
    expect(await memberRow(memberId)).toEqual({
      profile_id: priya,
      pending_email: null,
    });
    expect(await roleOf(priya)).toBe("member");
  });

  it("links at sign-in only through Google", async () => {
    const memberId = await t.createMember({ name: "Not Google" });
    await setAccount(manager, memberId, "someone@example.com");

    const other = await signIn("someone@example.com", "email");

    expect((await memberRow(memberId)).profile_id).toBeNull();
    expect(await roleOf(other)).toBe("guest");
  });

  it("unlinks, keeping a staff account's role", async () => {
    const memberId = await t.createMember({
      name: "Staff Member",
      profileId: trainer,
    });

    expect(await setAccount(owner, memberId, "")).toBe("unlinked");

    expect((await memberRow(memberId)).profile_id).toBeNull();
    expect(await roleOf(trainer)).toBe("trainer");
  });

  it("clears a waiting email when a guest is linked another way", async () => {
    const memberId = await t.createMember({ name: "Two Ways" });
    await setAccount(manager, memberId, "planned@example.com");
    const guest = await signIn("actual@example.com");

    await withUserContext(t.db, manager, (tx) =>
      tx.execute(
        sql`select public.link_guest_to_member(${guest}, ${memberId})`,
      ),
    );

    expect(await memberRow(memberId)).toEqual({
      profile_id: guest,
      pending_email: null,
    });
  });

  it("refuses an account another member already has", async () => {
    await signIn("taken@example.com");
    const holder = await t.createMember({ name: "Holder" });
    await setAccount(owner, holder, "taken@example.com");
    const code = (
      await t.client.query<{ member_code: string }>(
        "select member_code from public.members where id = $1",
        [holder],
      )
    ).rows[0].member_code;

    const memberId = await t.createMember({ name: "Wants It" });
    const message = await rejectionMessage(
      setAccount(owner, memberId, "taken@example.com"),
    );
    expect(message).toContain(`already linked to ${code}`);
  });

  it("refuses an email another member is already waiting for", async () => {
    const first = await t.createMember({ name: "First" });
    await setAccount(owner, first, "wait@example.com");
    const second = await t.createMember({ name: "Second" });

    const message = await rejectionMessage(
      setAccount(owner, second, "WAIT@example.com"),
    );
    expect(message).toMatch(/already waiting for that email/);
  });

  it("refuses something that isn't an email", async () => {
    const memberId = await t.createMember({ name: "Typo" });
    const message = await rejectionMessage(
      setAccount(owner, memberId, "rahul@gmail"),
    );
    expect(message).toMatch(/full email address/);
  });

  it("is not open to trainers", async () => {
    const memberId = await t.createMember({ name: "Guarded" });
    const message = await rejectionMessage(
      setAccount(trainer, memberId, "x@example.com"),
    );
    expect(message).toMatch(/Only the owner or a manager/);
  });

  it("keeps the waiting email out of direct edits", async () => {
    const memberId = await t.createMember({ name: "Direct" });
    const message = await rejectionMessage(
      withUserContext(t.db, owner, (tx) =>
        tx.execute(
          sql`update public.members set pending_email = 'x@example.com' where id = ${memberId}`,
        ),
      ),
    );
    expect(message).toMatch(/permission denied/);
  });
});
