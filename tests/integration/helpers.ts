import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { adminDb } from "@/db/client";
import { gymUsers, users } from "@/db/schema";
import { createMember, newMemberSchema } from "@/features/members/service";
import { listActivePlans } from "@/features/plans/service";
import { createGym, setupSchema } from "@/features/saas/service";
import { addDays, todayIst } from "@/lib/dates";
import type { Result } from "@/lib/errors";
import { gymRead, gymWrite, type Actor } from "@/lib/tenant";

export const today = todayIst();
let phone = 9_000_000_000;
export const newPhone = () => String(phone++);

async function newUser(name: string) {
  const [u] = await adminDb().insert(users).values({ name, email: `${randomUUID()}@test.local` }).returning();
  return u.id;
}

export async function makeGym(name = "Test Gym") {
  const userId = await newUser(`${name} owner`);
  const { gymId } = await createGym(userId, setupSchema.parse({
    gym: { name, address: "1 MG Road", city: "Pune", state: "Maharashtra", pincode: "411001", phone: "02012345678", gstin: "" },
    plan: { name: "Monthly", durationValue: "1", durationUnit: "month", pricePaise: "1000", joiningFeePaise: "200" },
  }));
  const owner: Actor = { gymId, userId, role: "owner", ip: null };
  const staffId = await newUser(`${name} staff`);
  await adminDb().insert(gymUsers).values({ gymId, userId: staffId, role: "staff" });
  const staff: Actor = { gymId, userId: staffId, role: "staff", ip: null };
  const [plan] = await gymRead(owner, "plans.view", listActivePlans);
  return { gymId, owner, staff, plan };
}
export type TestGym = Awaited<ReturnType<typeof makeGym>>;

export function saleInput(g: TestGym, extra: Record<string, unknown> = {}) {
  return { planId: g.plan.id, startDate: today, joiningFeePaise: "0", discountPaise: "", paidPaise: "1000", method: "cash", referenceNo: "", dueDate: addDays(today, 7), idempotencyKey: randomUUID(), ...extra };
}
export function memberInput(extra: Record<string, unknown> = {}) {
  return { name: "Asha Patil", phone: newPhone(), joinedOn: today, ...extra };
}
export function addMember(g: TestGym, sale: Record<string, unknown> | null = {}, member: Record<string, unknown> = {}, actor: Actor = g.owner) {
  return gymWrite(actor, "members.edit", newMemberSchema, { member: memberInput(member), sale: sale && saleInput(g, sale) }, createMember);
}
export function ok<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`Expected success, got ${r.error} ${JSON.stringify(r.fields)}`);
  return r.data;
}
export function errorOf(r: Result<unknown>) {
  return r.ok ? "no error" : r.error;
}
export async function setSubscriptionEnd(gymId: string, endsOn: string) {
  await adminDb().execute(sql`update gym_subscriptions set starts_on = least(starts_on, ${endsOn}::date), ends_on = ${endsOn} where gym_id = ${gymId}`);
}
