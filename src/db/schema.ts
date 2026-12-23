import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const ts = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();
const paise = (name: string) => bigint(name, { mode: "number" });
const day = (name: string) => date(name, { mode: "string" });

/* ---------- Accounts (Better Auth) ---------- */

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  isSuperAdmin: boolean("is_super_admin").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: ts("window_start").notNull(),
  count: integer("count").notNull(),
});

/* ---------- Gyms and SaaS billing ---------- */

export const gyms = pgTable("gyms", {
  id: id(),
  name: text("name").notNull(),
  logoId: text("logo_id"),
  address: text("address").notNull(),
  city: text("city").notNull(),
  state: text("state").notNull(),
  pincode: text("pincode").notNull(),
  phone: text("phone").notNull(),
  gstEnabled: boolean("gst_enabled").notNull().default(false),
  gstin: text("gstin"),
  gstRateBp: integer("gst_rate_bp").notNull().default(500),
  memberCodePrefix: text("member_code_prefix").notNull(),
  duplicateCheckinMinutes: integer("duplicate_checkin_minutes").notNull().default(60),
  staffCanOverride: boolean("staff_can_override").notNull().default(true),
  suspendedAt: ts("suspended_at"),
  suspendReason: text("suspend_reason"),
  lastActivityAt: ts("last_activity_at").notNull().defaultNow(),
  createdAt: createdAt(),
});

export const gymRole = pgEnum("gym_role", ["owner", "staff", "trainer"]);

export const gymUsers = pgTable(
  "gym_users",
  {
    id: id(),
    gymId: uuid("gym_id").notNull().references(() => gyms.id),
    // One login belongs to one gym until branches arrive in Phase 3.
    userId: uuid("user_id").notNull().unique().references(() => users.id),
    role: gymRole("role").notNull(),
    phone: text("phone"),
    deactivatedAt: ts("deactivated_at"),
    createdAt: createdAt(),
  },
  (t) => [index("gym_users_gym_idx").on(t.gymId)],
);

export const saasPlans = pgTable("saas_plans", {
  id: id(),
  name: text("name").notNull().unique(),
  memberLimit: integer("member_limit"), // null = no limit
  pricePaise: paise("price_paise").notNull(),
  durationMonths: integer("duration_months").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: createdAt(),
});

export const paymentMethod = pgEnum("payment_method", ["cash", "upi", "card", "bank"]);
export const subscriptionKind = pgEnum("subscription_kind", ["trial", "paid"]);

export const gymSubscriptions = pgTable(
  "gym_subscriptions",
  {
    id: id(),
    gymId: uuid("gym_id").notNull().references(() => gyms.id),
    kind: subscriptionKind("kind").notNull(),
    saasPlanId: uuid("saas_plan_id").references(() => saasPlans.id),
    planName: text("plan_name").notNull(),
    memberLimit: integer("member_limit"),
    pricePaise: paise("price_paise").notNull(),
    startsOn: day("starts_on").notNull(),
    endsOn: day("ends_on").notNull(),
    voidedAt: ts("voided_at"),
    createdAt: createdAt(),
  },
  (t) => [index("gym_subscriptions_gym_idx").on(t.gymId, t.endsOn)],
);

export const saasPaymentType = pgEnum("saas_payment_type", ["payment", "void"]);

export const gymSubscriptionPayments = pgTable(
  "gym_subscription_payments",
  {
    id: id(),
    gymId: uuid("gym_id").notNull().references(() => gyms.id),
    subscriptionId: uuid("subscription_id").notNull().references(() => gymSubscriptions.id),
    type: saasPaymentType("type").notNull(),
    amountPaise: paise("amount_paise").notNull(),
    method: paymentMethod("method").notNull(),
    referenceNo: text("reference_no"),
    paidOn: day("paid_on").notNull(),
    reason: text("reason"),
    recordedBy: uuid("recorded_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("gym_subscription_payments_gym_idx").on(t.gymId, t.paidOn),
    unique("gym_subscription_payments_once").on(t.subscriptionId, t.type),
    check("saas_amount_ok", sql`${t.amountPaise} >= 0`),
  ],
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    gymId: uuid("gym_id").references(() => gyms.id), // null = platform action
    actorId: uuid("actor_id").references(() => users.id),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_gym_idx").on(t.gymId, t.createdAt)],
);

/* ---------- Gym data: every table has gym_id ---------- */

const gymId = () => uuid("gym_id").notNull().references(() => gyms.id);

export const gymCounters = pgTable(
  "gym_counters",
  {
    gymId: gymId(),
    name: text("name").notNull(),
    period: text("period").notNull(),
    lastValue: integer("last_value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.gymId, t.name, t.period] })],
);

export const gender = pgEnum("gender", ["male", "female", "other"]);

export const members = pgTable(
  "members",
  {
    id: id(),
    gymId: gymId(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    phone: text("phone").notNull(), // 10 digits, without +91
    email: text("email"),
    photoId: text("photo_id"),
    gender: gender("gender"),
    dateOfBirth: day("date_of_birth"),
    address: text("address"),
    emergencyName: text("emergency_name"),
    emergencyPhone: text("emergency_phone"),
    joinedOn: day("joined_on").notNull(),
    notes: text("notes"),
    qrToken: text("qr_token").notNull().unique(),
    archivedAt: ts("archived_at"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("members_gym_id_id").on(t.gymId, t.id),
    uniqueIndex("members_gym_phone").on(t.gymId, t.phone),
    uniqueIndex("members_gym_code").on(t.gymId, t.code),
    index("members_gym_joined").on(t.gymId, t.joinedOn),
  ],
);

export const durationUnit = pgEnum("duration_unit", ["day", "month"]);

export const plans = pgTable(
  "plans",
  {
    id: id(),
    gymId: gymId(),
    name: text("name").notNull(),
    durationValue: integer("duration_value").notNull(),
    durationUnit: durationUnit("duration_unit").notNull(),
    pricePaise: paise("price_paise").notNull(),
    joiningFeePaise: paise("joining_fee_paise").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    unique("plans_gym_id_id").on(t.gymId, t.id),
    uniqueIndex("plans_gym_name").on(t.gymId, sql`lower(${t.name})`),
    check("plans_values_ok", sql`${t.durationValue} > 0 and ${t.pricePaise} >= 0 and ${t.joiningFeePaise} >= 0`),
  ],
);

export const membershipSource = pgEnum("membership_source", ["sale", "import"]);

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    gymId: gymId(),
    memberId: uuid("member_id").notNull(),
    planId: uuid("plan_id"),
    // Copied at purchase, so later plan edits never change old records.
    planName: text("plan_name").notNull(),
    durationValue: integer("duration_value").notNull(),
    durationUnit: durationUnit("duration_unit").notNull(),
    pricePaise: paise("price_paise").notNull(),
    joiningFeePaise: paise("joining_fee_paise").notNull().default(0),
    discountPaise: paise("discount_paise").notNull().default(0),
    totalPaise: paise("total_paise").notNull(),
    gstRateBp: integer("gst_rate_bp").notNull().default(0),
    gstPaise: paise("gst_paise").notNull().default(0), // already inside total
    // Imported records only: money collected before the gym used this app.
    openingPaidPaise: paise("opening_paid_paise").notNull().default(0),
    startDate: day("start_date").notNull(),
    endDate: day("end_date").notNull(),
    dueDate: day("due_date"),
    renewedFromId: uuid("renewed_from_id"),
    source: membershipSource("source").notNull().default("sale"),
    cancelledAt: ts("cancelled_at"),
    cancelledBy: uuid("cancelled_by").references(() => users.id),
    cancelReason: text("cancel_reason"),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("memberships_gym_id_id").on(t.gymId, t.id),
    unique("memberships_gym_id_member").on(t.gymId, t.id, t.memberId),
    foreignKey({ columns: [t.gymId, t.memberId], foreignColumns: [members.gymId, members.id] }),
    foreignKey({ columns: [t.gymId, t.planId], foreignColumns: [plans.gymId, plans.id] }),
    foreignKey({ columns: [t.gymId, t.renewedFromId], foreignColumns: [t.gymId, t.id] }),
    index("memberships_gym_end").on(t.gymId, t.endDate),
    index("memberships_gym_member").on(t.gymId, t.memberId),
    check("memberships_dates_ok", sql`${t.endDate} >= ${t.startDate}`),
    check(
      "memberships_total_ok",
      sql`${t.totalPaise} = ${t.pricePaise} + ${t.joiningFeePaise} - ${t.discountPaise} and ${t.totalPaise} >= 0 and ${t.discountPaise} >= 0 and ${t.pricePaise} >= 0 and ${t.joiningFeePaise} >= 0`,
    ),
    check("memberships_opening_ok", sql`${t.openingPaidPaise} between 0 and ${t.totalPaise}`),
  ],
);

export const paymentType = pgEnum("payment_type", ["payment", "void", "refund"]);

export const payments = pgTable(
  "payments",
  {
    id: id(),
    gymId: gymId(),
    memberId: uuid("member_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    type: paymentType("type").notNull(),
    reversesPaymentId: uuid("reverses_payment_id"),
    amountPaise: paise("amount_paise").notNull(),
    method: paymentMethod("method").notNull(),
    referenceNo: text("reference_no"),
    paidOn: day("paid_on").notNull(),
    receiptPeriod: text("receipt_period"),
    receiptNo: integer("receipt_no"),
    reason: text("reason"),
    idempotencyKey: uuid("idempotency_key"),
    collectedBy: uuid("collected_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique("payments_gym_id_id").on(t.gymId, t.id),
    foreignKey({
      columns: [t.gymId, t.membershipId, t.memberId],
      foreignColumns: [memberships.gymId, memberships.id, memberships.memberId],
    }),
    foreignKey({ columns: [t.gymId, t.reversesPaymentId], foreignColumns: [t.gymId, t.id] }),
    unique("payments_receipt").on(t.gymId, t.receiptPeriod, t.receiptNo),
    unique("payments_idempotency").on(t.gymId, t.idempotencyKey),
    uniqueIndex("payments_one_void").on(t.reversesPaymentId).where(sql`${t.type} = 'void'`),
    index("payments_gym_paid").on(t.gymId, t.paidOn),
    index("payments_gym_membership").on(t.gymId, t.membershipId),
    check("payments_amount_ok", sql`${t.amountPaise} > 0`),
    check(
      "payments_type_ok",
      sql`(${t.type} = 'payment' and ${t.receiptNo} is not null and ${t.receiptPeriod} is not null and ${t.reversesPaymentId} is null)
       or (${t.type} <> 'payment' and ${t.receiptNo} is null and ${t.reversesPaymentId} is not null and ${t.reason} is not null)`,
    ),
  ],
);

export const checkinMethod = pgEnum("checkin_method", ["phone", "code", "qr"]);

export const attendance = pgTable(
  "attendance",
  {
    id: id(),
    gymId: gymId(),
    memberId: uuid("member_id").notNull(),
    membershipId: uuid("membership_id"),
    checkedInAt: ts("checked_in_at").notNull().defaultNow(),
    method: checkinMethod("method").notNull(),
    checkedInBy: uuid("checked_in_by").notNull().references(() => users.id),
    overrideBy: uuid("override_by").references(() => users.id),
    overrideReason: text("override_reason"),
  },
  (t) => [
    foreignKey({ columns: [t.gymId, t.memberId], foreignColumns: [members.gymId, members.id] }),
    foreignKey({ columns: [t.gymId, t.membershipId], foreignColumns: [memberships.gymId, memberships.id] }),
    index("attendance_gym_time").on(t.gymId, t.checkedInAt),
    index("attendance_gym_member").on(t.gymId, t.memberId, t.checkedInAt),
  ],
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: id(),
    gymId: gymId(),
    memberId: uuid("member_id").notNull(),
    note: text("note").notNull(),
    nextFollowUpOn: day("next_follow_up_on"),
    createdBy: uuid("created_by").notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({ columns: [t.gymId, t.memberId], foreignColumns: [members.gymId, members.id] }),
    index("follow_ups_gym_member").on(t.gymId, t.memberId, t.createdAt),
    index("follow_ups_gym_next").on(t.gymId, t.nextFollowUpOn),
  ],
);
