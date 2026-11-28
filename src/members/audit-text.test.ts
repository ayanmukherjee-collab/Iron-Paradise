import { describe, expect, it } from "vitest";
import { describeAuditEntry } from "@/members/audit-text";

describe("describeAuditEntry for check-in changes", () => {
  it("names desk displays set up and switched off", () => {
    expect(
      describeAuditEntry({
        tableName: "desk_displays",
        action: "insert",
        before: null,
        after: { label: "Front desk", revoked_at: null },
      }),
    ).toBe('Desk display "Front desk" set up');
    expect(
      describeAuditEntry({
        tableName: "desk_displays",
        action: "update",
        before: { label: "Front desk", revoked_at: null },
        after: { label: "Front desk", revoked_at: "2026-11-19T10:00:00Z" },
      }),
    ).toBe('Desk display "Front desk" switched off');
  });

  it("tells a printed-QR switch from a gone-quiet change", () => {
    expect(
      describeAuditEntry({
        tableName: "gym_settings",
        action: "update",
        before: { printed_qr_enabled: true, gone_quiet_days: 30 },
        after: { printed_qr_enabled: false, gone_quiet_days: 30 },
      }),
    ).toBe("Printed check-in QR switched off");
    expect(
      describeAuditEntry({
        tableName: "gym_settings",
        action: "update",
        before: { printed_qr_enabled: true, gone_quiet_days: 30 },
        after: { printed_qr_enabled: true, gone_quiet_days: 45 },
      }),
    ).toBe('"Gone quiet" set to 45 days');
  });

  it("says the printed code was replaced without showing it", () => {
    expect(
      describeAuditEntry({
        tableName: "checkin_codes",
        action: "update",
        before: null,
        after: { printed_code: "replaced" },
      }),
    ).toBe("Printed check-in code replaced");
  });
});

describe("describeAuditEntry for account links", () => {
  const member = { member_code: "IP-0003", full_name: "Test Member" };
  it("says when a member is linked and unlinked", () => {
    expect(
      describeAuditEntry({
        tableName: "members",
        action: "update",
        before: { ...member, profile_id: null },
        after: { ...member, profile_id: "a-profile" },
      }),
    ).toBe("IP-0003 Test Member linked to an account");
    expect(
      describeAuditEntry({
        tableName: "members",
        action: "update",
        before: { ...member, profile_id: "a-profile" },
        after: { ...member, profile_id: null },
      }),
    ).toBe("IP-0003 Test Member unlinked from its account");
  });

  it("says when a member moves to another account", () => {
    expect(
      describeAuditEntry({
        tableName: "members",
        action: "update",
        before: { ...member, profile_id: "a-profile" },
        after: { ...member, profile_id: "b-profile" },
      }),
    ).toBe("IP-0003 Test Member moved to another account");
  });

  it("says when a member waits for an email, and stops", () => {
    expect(
      describeAuditEntry({
        tableName: "members",
        action: "update",
        before: { ...member, profile_id: null, pending_email: null },
        after: { ...member, profile_id: null, pending_email: "a@gmail.com" },
      }),
    ).toBe("IP-0003 Test Member waits for a@gmail.com to sign in");
    expect(
      describeAuditEntry({
        tableName: "members",
        action: "update",
        before: { ...member, profile_id: null, pending_email: "a@gmail.com" },
        after: { ...member, profile_id: null, pending_email: null },
      }),
    ).toBe("IP-0003 Test Member no longer waits for an email");
  });
});

describe("describeAuditEntry for due-day changes", () => {
  it("says when the first payment moves the due day", () => {
    expect(
      describeAuditEntry({
        tableName: "memberships",
        action: "update",
        before: { starts_on: "2026-01-06", billing_starts_on: null },
        after: { starts_on: "2026-01-06", billing_starts_on: "2026-01-08" },
      }),
    ).toBe("Dues now fall monthly from 2026-01-08");
  });

  it("names the day staff moved the due date to", () => {
    expect(
      describeAuditEntry({
        tableName: "memberships",
        action: "update",
        before: { due_changes: [{ from_period: 0, due_on: "2026-01-08" }] },
        after: {
          due_changes: [
            { from_period: 0, due_on: "2026-01-08" },
            { from_period: 3, due_on: "2026-04-20" },
          ],
        },
      }),
    ).toBe("Due date moved: dues now fall monthly from 2026-04-20");
  });

  it("keeps staff's first due date when the first payment lands", () => {
    const dueChanges = [{ from_period: 0, due_on: "2026-01-02" }];
    expect(
      describeAuditEntry({
        tableName: "memberships",
        action: "update",
        before: { billing_starts_on: null, due_changes: dueChanges },
        after: { billing_starts_on: "2026-01-08", due_changes: dueChanges },
      }),
    ).toBe("Due date moved: dues now fall monthly from 2026-01-02");
  });
});

describe("describeAuditEntry for the bulletin", () => {
  it("names hours changes, closures and notices", () => {
    const hours = { mon: [{ open: "05:00", close: "10:00" }] };
    expect(
      describeAuditEntry({
        tableName: "gym_settings",
        action: "update",
        before: { weekly_hours: hours, gone_quiet_days: 30 },
        after: { weekly_hours: { mon: [] }, gone_quiet_days: 30 },
      }),
    ).toBe("Opening hours changed");
    expect(
      describeAuditEntry({
        tableName: "gym_closures",
        action: "insert",
        before: null,
        after: { closes_on: "2026-11-20", hours: null, reason: "Diwali" },
      }),
    ).toBe("Closed all day on 2026-11-20: Diwali");
    expect(
      describeAuditEntry({
        tableName: "gym_closures",
        action: "delete",
        before: { closes_on: "2026-11-20", hours: null, reason: "" },
        after: null,
      }),
    ).toBe("Reopened 2026-11-20");
    expect(
      describeAuditEntry({
        tableName: "announcements",
        action: "update",
        before: { title: "Water off", pinned: false },
        after: { title: "Water off", pinned: true },
      }),
    ).toBe("Notice pinned: Water off");
  });
});

describe("describeAuditEntry for deleted members", () => {
  it("names the deleted member by their ID only", () => {
    expect(
      describeAuditEntry({
        tableName: "members",
        action: "delete",
        before: { member_code: "IP-0042" },
        after: null,
      }),
    ).toBe("Deleted member IP-0042 and all their records");
  });
});
