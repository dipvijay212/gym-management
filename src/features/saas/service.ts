import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { adminDb, type Tx } from "@/db/client";
import { auditLogs, gyms, gymSubscriptionPayments, gymSubscriptions, gymUsers, plans, saasPlans } from "@/db/schema";
import { planSchema } from "@/features/plans/service";
import { gymDetails } from "@/features/settings/service";
import { GRACE_DAYS, gymAccess, TRIAL_DAYS, type AccessState } from "@/lib/access";
import { addDays, membershipEndDate, renewalStartDate, todayIst } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import type { AuditAction } from "@/lib/tenant";
import { dateString, id, optionalText, paymentMethod, requiredText, rupees, wholeNumber } from "@/lib/validation";

/** Super Admin work: uses the admin connection and is reachable only after requireSuperAdmin(). */

export const setupSchema = z.object({ gym: z.object(gymDetails), plan: planSchema });
export const saasPlanSchema = z.object({
  id: z.preprocess((v) => v || null, id.nullable()),
  name: requiredText(60),
  memberLimit: z.preprocess((v) => (v === "" || v === undefined ? null : v), wholeNumber(1, 1_000_000).nullable()),
  pricePaise: rupees,
  durationMonths: wholeNumber(1, 60),
  isActive: z.boolean().default(true),
});
export const recordPaymentSchema = z.object({
  gymId: id, saasPlanId: id, amountPaise: rupees, method: paymentMethod, referenceNo: optionalText(60), paidOn: dateString,
});
export const voidSaasPaymentSchema = z.object({ gymId: id, subscriptionId: id, reason: requiredText(300) });
export const suspendSchema = z.object({ gymId: id, reason: requiredText(300) });
export const gymIdSchema = z.object({ gymId: id });

async function log(tx: Tx, actorId: string, gymId: string | null, action: AuditAction, entity: string, entityId: string, after: unknown) {
  await tx.insert(auditLogs).values({ gymId, actorId, action, entity, entityId, after });
}

function codePrefix(name: string) {
  const words = name.toUpperCase().replace(/[^A-Z\s]/g, "").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "GYM")).slice(0, 3);
}

/** Creates the gym, its owner role, the free trial and the first plan together. */
export async function createGym(userId: string, input: z.output<typeof setupSchema>) {
  const today = todayIst();
  return adminDb().transaction(async (tx) => {
    const [gym] = await tx.insert(gyms).values({
      ...input.gym, gstEnabled: Boolean(input.gym.gstin), memberCodePrefix: codePrefix(input.gym.name),
    }).returning({ id: gyms.id });
    const [link] = await tx.insert(gymUsers).values({ gymId: gym.id, userId, role: "owner" }).onConflictDoNothing().returning({ id: gymUsers.id });
    if (!link) throw new AppError("alreadyHasGym");
    await tx.insert(gymSubscriptions).values({
      gymId: gym.id, kind: "trial", planName: "Free trial", pricePaise: 0, startsOn: today, endsOn: addDays(today, TRIAL_DAYS - 1),
    });
    await tx.insert(plans).values({ ...input.plan, gymId: gym.id });
    await log(tx, userId, gym.id, "gymCreated", "gym", gym.id, { name: input.gym.name });
    return { gymId: gym.id };
  });
}

export async function saveSaasPlan(actorId: string, { id: planId, ...input }: z.output<typeof saasPlanSchema>) {
  return adminDb().transaction(async (tx) => {
    const [row] = planId
      ? await tx.update(saasPlans).set(input).where(eq(saasPlans.id, planId)).returning({ id: saasPlans.id })
      : await tx.insert(saasPlans).values(input).returning({ id: saasPlans.id });
    if (!row) throw new AppError("notFound");
    await log(tx, actorId, null, "saasPlanSaved", "saas_plan", row.id, input);
    return row;
  });
}

/** Records money received from a gym and extends its access from the current end date, or from today if it has lapsed. */
export async function recordGymPayment(actorId: string, input: z.output<typeof recordPaymentSchema>) {
  const today = todayIst();
  if (input.paidOn > today) throw new AppError("checkFields", { paidOn: "dateFuture" });
  return adminDb().transaction(async (tx) => {
    const [gym] = await tx.select({ id: gyms.id }).from(gyms).where(eq(gyms.id, input.gymId)).for("update");
    const [plan] = await tx.select().from(saasPlans).where(and(eq(saasPlans.id, input.saasPlanId), eq(saasPlans.isActive, true)));
    if (!gym || !plan) throw new AppError("notFound");
    const [last] = await tx.select({ endsOn: gymSubscriptions.endsOn }).from(gymSubscriptions)
      .where(and(eq(gymSubscriptions.gymId, gym.id), isNull(gymSubscriptions.voidedAt))).orderBy(desc(gymSubscriptions.endsOn)).limit(1);
    const startsOn = renewalStartDate(last?.endsOn ?? null, today);
    const [sub] = await tx.insert(gymSubscriptions).values({
      gymId: gym.id, kind: "paid", saasPlanId: plan.id, planName: plan.name, memberLimit: plan.memberLimit, pricePaise: plan.pricePaise,
      startsOn, endsOn: membershipEndDate(startsOn, plan.durationMonths, "month"),
    }).returning();
    await tx.insert(gymSubscriptionPayments).values({
      gymId: gym.id, subscriptionId: sub.id, type: "payment", amountPaise: input.amountPaise, method: input.method,
      referenceNo: input.referenceNo, paidOn: input.paidOn, recordedBy: actorId,
    });
    await log(tx, actorId, gym.id, "subscriptionPaid", "subscription", sub.id, { plan: plan.name, amountPaise: input.amountPaise, endsOn: sub.endsOn });
    return { endsOn: sub.endsOn };
  });
}

/** Corrects a wrongly recorded payment: the entry stays, a void is added, and that access period ends. */
export async function voidGymPayment(actorId: string, input: z.output<typeof voidSaasPaymentSchema>) {
  return adminDb().transaction(async (tx) => {
    const [sub] = await tx.update(gymSubscriptions).set({ voidedAt: new Date() })
      .where(and(eq(gymSubscriptions.gymId, input.gymId), eq(gymSubscriptions.id, input.subscriptionId), eq(gymSubscriptions.kind, "paid"), isNull(gymSubscriptions.voidedAt)))
      .returning({ id: gymSubscriptions.id });
    if (!sub) throw new AppError("alreadyVoided");
    const [paid] = await tx.select().from(gymSubscriptionPayments)
      .where(and(eq(gymSubscriptionPayments.subscriptionId, sub.id), eq(gymSubscriptionPayments.type, "payment")));
    await tx.insert(gymSubscriptionPayments).values({
      gymId: input.gymId, subscriptionId: sub.id, type: "void", amountPaise: paid.amountPaise, method: paid.method,
      paidOn: paid.paidOn, reason: input.reason, recordedBy: actorId,
    });
    await log(tx, actorId, input.gymId, "subscriptionVoided", "subscription", sub.id, { reason: input.reason });
    return sub;
  });
}

export async function setSuspended(actorId: string, gymId: string, reason: string | null) {
  return adminDb().transaction(async (tx) => {
    const [row] = await tx.update(gyms).set({ suspendedAt: reason ? new Date() : null, suspendReason: reason }).where(eq(gyms.id, gymId)).returning({ id: gyms.id });
    if (!row) throw new AppError("notFound");
    await log(tx, actorId, gymId, reason ? "gymSuspended" : "gymReactivated", "gym", gymId, { reason });
    return row;
  });
}

export const GYM_STATES = ["trial", "active", "grace", "readonly", "suspended"] as const satisfies readonly AccessState[];

/** SQL twin of gymAccess(), needed for filtering. A test checks that both agree. */
const gymStates = (today: string) => sql`
  select g.*, s.kind, s.ends_on, s.plan_name,
    case when g.suspended_at is not null then 'suspended'
         when s.ends_on is null or ${today}::date > s.ends_on + ${GRACE_DAYS}::int then 'readonly'
         when ${today}::date > s.ends_on then 'grace'
         when s.kind = 'trial' then 'trial' else 'active' end as access_state
  from gyms g left join lateral (
    select kind, ends_on, plan_name from gym_subscriptions x where x.gym_id = g.id and x.voided_at is null order by x.ends_on desc limit 1
  ) s on true`;

export interface GymRow extends Record<string, unknown> {
  id: string; name: string; city: string; phone: string; state: AccessState; plan_name: string | null; ends_on: string | null;
  members: number; last_activity_at: string; total: number;
}
export async function listGyms(f: { q: string; state: AccessState | null; page: number }, today = todayIst()) {
  return toPage(await adminDb().execute<GymRow>(sql`
    select g.id, g.name, g.city, g.phone, g.access_state as state, g.plan_name, g.ends_on::text as ends_on, g.last_activity_at,
      (select count(*) from members m where m.gym_id = g.id and m.archived_at is null)::int as members, (count(*) over())::int as total
    from (${gymStates(today)}) g
    where true ${f.state ? sql`and g.access_state = ${f.state}` : sql``}
      ${f.q ? sql`and (g.name ilike ${like(f.q)} or g.city ilike ${like(f.q)} or g.phone like ${like(f.q)})` : sql``}
    order by lower(g.name) limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}

export async function countGymStates(today = todayIst()) {
  const rows = await adminDb().execute<{ state: AccessState; n: number }>(sql`select access_state as state, count(*)::int as n from (${gymStates(today)}) g group by 1`);
  return Object.fromEntries(GYM_STATES.map((s) => [s, [...rows].find((r) => r.state === s)?.n ?? 0])) as Record<AccessState, number>;
}

export async function getGym(gymId: string) {
  const db = adminDb();
  const [gym] = await db.select().from(gyms).where(eq(gyms.id, gymId));
  if (!gym) return null;
  const [owner] = await db.execute<{ name: string; email: string }>(sql`
    select u.name, u.email from gym_users g join users u on u.id = g.user_id where g.gym_id = ${gymId} and g.role = 'owner' limit 1`);
  const [members] = await db.execute<{ n: number }>(sql`select count(*)::int as n from members where gym_id = ${gymId} and archived_at is null`);
  const history = [...(await db.execute<{
    id: string; kind: "trial" | "paid"; plan_name: string; starts_on: string; ends_on: string; voided: boolean; member_limit: number | null;
    amount: number | null; method: z.output<typeof paymentMethod> | null; reference_no: string | null; paid_on: string | null; void_reason: string | null;
  }>(sql`
    select s.id, s.kind, s.plan_name, s.starts_on::text as starts_on, s.ends_on::text as ends_on, s.voided_at is not null as voided, s.member_limit,
      p.amount_paise::float8 as amount, p.method, p.reference_no, p.paid_on::text as paid_on, v.reason as void_reason
    from gym_subscriptions s
    left join gym_subscription_payments p on p.subscription_id = s.id and p.type = 'payment'
    left join gym_subscription_payments v on v.subscription_id = s.id and v.type = 'void'
    where s.gym_id = ${gymId} order by s.starts_on desc, s.created_at desc`))];
  const last = history.filter((h) => !h.voided).sort((a, b) => b.ends_on.localeCompare(a.ends_on))[0];
  const access = gymAccess(last ? { kind: last.kind, endsOn: last.ends_on } : null, gym.suspendedAt !== null, todayIst());
  return { gym, owner: owner ?? null, members: members.n, history, access };
}

export async function listSaasPlans(f: { q: string; status: "active" | "inactive" | null; page: number }) {
  const rows = await adminDb().select({
    id: saasPlans.id, name: saasPlans.name, memberLimit: saasPlans.memberLimit, pricePaise: saasPlans.pricePaise,
    durationMonths: saasPlans.durationMonths, isActive: saasPlans.isActive, total: sql<number>`(count(*) over())::int`,
  }).from(saasPlans).where(and(
    f.q ? sql`${saasPlans.name} ilike ${like(f.q)}` : undefined,
    f.status ? eq(saasPlans.isActive, f.status === "active") : undefined,
  )).orderBy(saasPlans.pricePaise, saasPlans.name).limit(PAGE_SIZE).offset((f.page - 1) * PAGE_SIZE);
  return toPage(rows, f.page);
}
export async function activeSaasPlans() {
  return adminDb().select().from(saasPlans).where(eq(saasPlans.isActive, true)).orderBy(saasPlans.pricePaise);
}
