// Typed mirror of the tables created in supabase/migrations. The SQL files are
// the source of truth (they hold the RLS policies, grants and triggers);
// schema.test.ts fails if this file drifts from them.
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  customType,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { TimeRange, WeeklyHours } from "@/bulletin/types";

/** One entry of memberships.due_changes, as stored. */
export interface DueChangeRow {
  from_period: number;
  /** The date before freezes push it. */
  due_on: string;
}

const bytea = customType<{ data: Uint8Array }>({ dataType: () => "bytea" });

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
};

const currentUser = sql`auth.uid()`;

export const appRole = pgEnum("app_role", [
  "owner",
  "manager",
  "trainer",
  "member",
  "guest",
]);

export const paymentMethod = pgEnum("payment_method", ["cash", "upi", "other"]);

export const attendanceMethod = pgEnum("attendance_method", ["qr", "manual"]);

export const reminderStage = pgEnum("reminder_stage", [
  "due_soon",
  "due_today",
  "overdue",
]);

export const notificationChannel = pgEnum("notification_channel", [
  "push",
  "email",
  "whatsapp",
]);

export const notificationStatus = pgEnum("notification_status", [
  "sending",
  "sent",
  "failed",
]);

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  fullName: text("full_name").notNull().default(""),
  email: text("email"),
  role: appRole("role").notNull().default("guest"),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const members = pgTable("members", {
  id: uuid("id").primaryKey().defaultRandom(),
  // Assigned by the database from member_code_seq (IP-0001, IP-0002, …).
  memberCode: text("member_code")
    .notNull()
    .unique()
    .default(
      sql`'IP-' || lpad(nextval('public.member_code_seq')::text, 4, '0')`,
    ),
  fullName: text("full_name").notNull(),
  phone: text("phone").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  profileId: uuid("profile_id").references(() => profiles.id),
  // An email staff typed before that person ever signed in; their first
  // Google sign-in links them (see set_member_account).
  pendingEmail: text("pending_email"),
  reminderConsentAt: timestamp("reminder_consent_at", { withTimezone: true }),
  remindersMuted: boolean("reminders_muted").notNull().default(false),
  createdBy: uuid("created_by").default(currentUser),
  ...timestamps,
});

export const plans = pgTable("plans", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  // How long a payment for this plan pays for. Plans carry no price: the
  // amount is whatever the member actually paid.
  durationMonths: smallint("duration_months").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const memberships = pgTable("memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  planId: uuid("plan_id").references(() => plans.id),
  startsOn: date("starts_on").notNull(),
  endedOn: date("ended_on"),
  // The first payment's day, which sets the monthly due day; null until the
  // first payment, meaning the joining day. Written only by database
  // triggers on payments and voids.
  billingStartsOn: date("billing_starts_on"),
  // Where staff moved the due date, oldest first; see the due_date_changes
  // migration. A change at period 0 replaces billingStartsOn.
  dueChanges: jsonb("due_changes")
    .$type<DueChangeRow[]>()
    .notNull()
    .default(sql`'[]'::jsonb`),
  // The price list the app suggests amounts from; null means a custom fee.
  // The fee rows follow it (see the price_lists migration).
  priceListId: uuid("price_list_id").references(() => priceLists.id),
  /** The cardio add-on, at gym_settings.cardio_paise a month. */
  cardio: boolean("cardio").notNull().default(false),
  createdBy: uuid("created_by").default(currentUser),
  ...timestamps,
});

/** Prices for some of the plans; each member is given one list. */
export const priceLists = pgTable("price_lists", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  isActive: boolean("is_active").notNull().default(true),
  ...timestamps,
});

export const priceListPrices = pgTable(
  "price_list_prices",
  {
    priceListId: uuid("price_list_id")
      .notNull()
      .references(() => priceLists.id, { onDelete: "cascade" }),
    planId: uuid("plan_id")
      .notNull()
      .references(() => plans.id),
    pricePaise: integer("price_paise").notNull(),
  },
  (table) => [primaryKey({ columns: [table.priceListId, table.planId] })],
);

export const membershipFees = pgTable("membership_fees", {
  id: uuid("id").primaryKey().defaultRandom(),
  membershipId: uuid("membership_id")
    .notNull()
    .references(() => memberships.id),
  feePaise: integer("fee_paise").notNull(),
  effectiveFrom: date("effective_from").notNull(),
  note: text("note"),
  setBy: uuid("set_by").notNull().default(currentUser),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const membershipFreezes = pgTable("membership_freezes", {
  id: uuid("id").primaryKey().defaultRandom(),
  membershipId: uuid("membership_id")
    .notNull()
    .references(() => memberships.id),
  startsOn: date("starts_on").notNull(),
  // Last frozen day; null means frozen until further notice.
  endsOn: date("ends_on"),
  note: text("note"),
  createdBy: uuid("created_by").notNull().default(currentUser),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const gymSettings = pgTable("gym_settings", {
  id: boolean("id").primaryKey().default(true),
  goneQuietDays: smallint("gone_quiet_days").notNull().default(30),
  printedQrEnabled: boolean("printed_qr_enabled").notNull().default(true),
  // Opening hours, published to members in bulletin.json
  // (src/bulletin/types.ts). Check-ins outside them are refused.
  weeklyHours: jsonb("weekly_hours").$type<WeeklyHours>().notNull(),
  crowdCapacity: smallint("crowd_capacity").notNull().default(40),
  crowdMultiplier: numeric("crowd_multiplier", { precision: 3, scale: 2 })
    .notNull()
    .default("1.00"),
  crowdFullMinutes: smallint("crowd_full_minutes").notNull().default(45),
  crowdGoneMinutes: smallint("crowd_gone_minutes").notNull().default(120),
  /** The cardio add-on, a month, for any plan. */
  cardioPaise: integer("cardio_paise").notNull().default(20000),
  // The gym's business UPI ID and the name UPI apps show, for members
  // paying in the app (see the upi_self_pay migration).
  upiId: text("upi_id"),
  upiName: text("upi_name"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** A day shut, or kept to fewer openings (hours). */
export const gymClosures = pgTable("gym_closures", {
  id: uuid("id").primaryKey().defaultRandom(),
  closesOn: date("closes_on").notNull().unique(),
  reason: text("reason").notNull().default(""),
  /** null: closed all day; otherwise the openings that still run. */
  hours: jsonb("hours").$type<TimeRange[] | null>(),
  createdBy: uuid("created_by").notNull().default(currentUser),
  ...timestamps,
});

export const announcements = pgTable("announcements", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  pinned: boolean("pinned").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdBy: uuid("created_by").notNull().default(currentUser),
  ...timestamps,
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  // Always the same member as memberId; a composite foreign key enforces it.
  membershipId: uuid("membership_id")
    .notNull()
    .references(() => memberships.id),
  // The first period this payment pays for (0 = the first due date).
  firstPeriod: smallint("first_period").notNull(),
  // How many months it pays for, from firstPeriod on (one of the plans).
  // The amount is what was received; it never decides what is paid.
  months: smallint("months").notNull().default(1),
  amountPaise: integer("amount_paise").notNull(),
  method: paymentMethod("method").notNull(),
  paidOn: date("paid_on").notNull(),
  receiptNumber: text("receipt_number"),
  slipPath: text("slip_path"),
  note: text("note"),
  replacesPaymentId: uuid("replaces_payment_id"),
  // Written only by the yearly close (private.close_year): one entry that
  // stands in for a membership's payments older than the cut-off. It counts
  // towards the ledger but is not money taken that day.
  carriedForward: boolean("carried_forward").notNull().default(false),
  recordedBy: uuid("recorded_by").notNull().default(currentUser),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const paymentVoids = pgTable("payment_voids", {
  paymentId: uuid("payment_id")
    .primaryKey()
    .references(() => payments.id),
  reason: text("reason").notNull(),
  voidedBy: uuid("voided_by").notNull().default(currentUser),
  voidedAt: timestamp("voided_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const attendance = pgTable("attendance", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  checkedInAt: timestamp("checked_in_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  // Filled in by the database: the gym's local day (Asia/Kolkata).
  gymDate: date("gym_date")
    .notNull()
    .default(sql`(now() at time zone 'Asia/Kolkata')::date`),
  method: attendanceMethod("method").notNull(),
  markedBy: uuid("marked_by").default(currentUser),
});

export const claimTokens = pgTable("claim_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  tokenHash: bytea("token_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  usedBy: uuid("used_by"),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const deskDisplays = pgTable("desk_displays", {
  id: uuid("id").primaryKey().defaultRandom(),
  label: text("label").notNull(),
  tokenHash: bytea("token_hash").notNull(),
  createdBy: uuid("created_by").notNull().default(currentUser),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  memberId: uuid("member_id")
    .notNull()
    .references(() => members.id),
  // Always the same member as memberId; a composite foreign key enforces it.
  membershipId: uuid("membership_id")
    .notNull()
    .references(() => memberships.id),
  period: smallint("period").notNull(),
  stage: reminderStage("stage").notNull(),
  channel: notificationChannel("channel").notNull(),
  status: notificationStatus("status").notNull().default("sending"),
  dueOn: date("due_on").notNull(),
  amountPaise: integer("amount_paise").notNull(),
  error: text("error"),
  // Null when the daily job sent it.
  sentBy: uuid("sent_by").references(() => profiles.id),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => profiles.id),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: bigint("id", { mode: "number" }).primaryKey(),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  actorId: uuid("actor_id"),
  tableName: text("table_name").notNull(),
  recordId: text("record_id").notNull(),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
});
