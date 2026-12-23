import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { adminDb, appDb } from "@/db/client";
import { attendance, followUps, members, memberships, payments, plans } from "@/db/schema";
import { checkIn, checkInSchema, listAttendance } from "@/features/attendance/service";
import { listAudit } from "@/features/audit/service";
import { getMemberRecord, listMembers, memberIdSchema, setArchived, updateMember, updateMemberSchema } from "@/features/members/service";
import { cancelMembership, cancelSchema, renewSchema, sellMembership } from "@/features/memberships/service";
import { collectPayment, collectSchema, getPayment, listPayments, refundPayment, refundSchema, voidPayment, voidSchema } from "@/features/payments/service";
import { getPlan, planUpdateSchema, updatePlan } from "@/features/plans/service";
import { addFollowUp, followUpSchema, listRenewals } from "@/features/renewals/service";
import { listStaff, setStaffActive, staffActiveSchema } from "@/features/staff/service";
import { gymRead, gymWrite, withGym } from "@/lib/tenant";
import { addMember, errorOf, makeGym, memberInput, ok, saleInput, today, type TestGym } from "./helpers";

let a: TestGym, b: TestGym;
let victim: { memberId: string; membershipId: string; paymentId: string; phone: string; qr: string; code: string };

beforeAll(async () => {
  [a, b] = await Promise.all([makeGym("Gym A"), makeGym("Gym B")]);
  const { memberId, paymentId } = ok(await addMember(b, { paidPaise: "400" }));
  const [m] = await adminDb().select().from(members).where(eq(members.id, memberId));
  const [ms] = await adminDb().select().from(memberships).where(eq(memberships.memberId, memberId));
  victim = { memberId, membershipId: ms.id, paymentId: paymentId!, phone: m.phone, qr: m.qrToken, code: m.code };
  ok(await gymWrite(b.owner, "attendance.checkin", checkInSchema, { query: m.phone }, checkIn));
  ok(await gymWrite(b.owner, "followups.add", followUpSchema, { memberId, note: "call" }, addFollowUp));
});

async function snapshot() {
  const db = adminDb();
  const of = (t: typeof members | typeof memberships | typeof payments | typeof plans | typeof attendance | typeof followUps) => db.select().from(t).where(eq(t.gymId, b.gymId));
  return JSON.stringify(await Promise.all([of(members), of(memberships), of(payments), of(plans), of(attendance), of(followUps)]));
}

describe("Gym A cannot read Gym B", () => {
  it("by id", async () => {
    await withGym(a.owner, async (ctx) => {
      expect(await getMemberRecord(ctx, victim.memberId)).toBeNull();
      expect(await getPayment(ctx, victim.paymentId)).toBeNull();
      expect(await getPlan(ctx, b.plan.id)).toBeNull();
    });
  });
  it("in any list", async () => {
    await withGym(a.owner, async (ctx) => {
      const none = { from: null, to: null, page: 1 };
      expect((await listMembers(ctx, { q: "", status: null, joinedFrom: null, joinedTo: null, page: 1 })).total).toBe(0);
      expect((await listPayments(ctx, { q: "", method: null, type: null, ...none })).total).toBe(0);
      expect((await listAttendance(ctx, { q: "", kind: null, ...none })).total).toBe(0);
      expect((await listRenewals(ctx, { tab: "dues", q: "", followUp: null, page: 1 })).total).toBe(0);
      const staff = await listStaff(ctx, { q: "", status: null, page: 1 });
      expect(staff.rows.every((s) => s.name.startsWith("Gym A"))).toBe(true);
      const log = await listAudit(ctx, { q: "", entity: null, ...none });
      expect(log.rows.every((r) => r.actor_name?.startsWith("Gym A"))).toBe(true);
    });
  });
  it("even with raw SQL that forgets the gym filter", async () => {
    await withGym(a.owner, async ({ tx }) => {
      for (const table of ["members", "memberships", "payments", "attendance", "follow_ups", "plans", "gym_users", "gym_subscriptions", "audit_logs", "gym_counters", "membership_balances"]) {
        const [row] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(table)} where gym_id = ${b.gymId}`);
        expect(row.n, table).toBe(0);
      }
      const [g] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from gyms`);
      expect(g.n).toBe(1);
      const [u] = await tx.execute<{ n: number }>(sql`select count(*)::int as n from (select id from users) u`);
      expect(u.n).toBe(2);
    });
  });
  it("and a connection with no gym set sees nothing", async () => {
    const [row] = await appDb().execute<{ n: number }>(sql`select count(*)::int as n from members`);
    expect(row.n).toBe(0);
  });
  it("and the app role cannot read passwords or sessions", async () => {
    await expect(appDb().execute(sql`select password from accounts`)).rejects.toThrow();
    await expect(appDb().execute(sql`select token from sessions`)).rejects.toThrow();
  });
});

describe("Gym A cannot change Gym B", () => {
  it("through any write, and Gym B's data is untouched", async () => {
    const before = await snapshot();
    const { owner } = a;
    const results = await Promise.all([
      gymWrite(owner, "members.edit", updateMemberSchema, { ...memberInput(), id: victim.memberId }, updateMember),
      gymWrite(owner, "members.archive", memberIdSchema, { id: victim.memberId }, (c, v) => setArchived(c, v.id, true)),
      gymWrite(owner, "memberships.sell", renewSchema, { ...saleInput(a), memberId: victim.memberId }, (c, { memberId, ...s }) => sellMembership(c, memberId, s)),
      gymWrite(owner, "memberships.cancel", cancelSchema, { membershipId: victim.membershipId, reason: "x" }, cancelMembership),
      gymWrite(owner, "payments.collect", collectSchema, { membershipId: victim.membershipId, amountPaise: "1", method: "cash", idempotencyKey: randomUUID() }, collectPayment),
      gymWrite(owner, "payments.reverse", voidSchema, { paymentId: victim.paymentId, reason: "x" }, voidPayment),
      gymWrite(owner, "payments.reverse", refundSchema, { paymentId: victim.paymentId, amountPaise: "1", method: "cash", reason: "x", idempotencyKey: randomUUID() }, refundPayment),
      gymWrite(owner, "plans.manage", planUpdateSchema, { id: b.plan.id, name: "Hacked", durationValue: "1", durationUnit: "day", pricePaise: "1" }, updatePlan),
      gymWrite(owner, "followups.add", followUpSchema, { memberId: victim.memberId, note: "x" }, addFollowUp),
      gymWrite(owner, "attendance.checkin", checkInSchema, { query: victim.phone }, checkIn),
      gymWrite(owner, "attendance.checkin", checkInSchema, { query: victim.qr }, checkIn),
      addMember(a, { planId: b.plan.id }),
    ]);
    expect(results.filter((r) => r.ok)).toEqual([]);
    const [bStaff] = await adminDb().execute<{ id: string }>(sql`select id from gym_users where gym_id = ${b.gymId} and role = 'staff'`);
    expect(errorOf(await gymWrite(owner, "staff.manage", staffActiveSchema, { id: bStaff.id, isActive: false }, setStaffActive))).toBe("notFound");
    expect(await snapshot()).toBe(before);
  });
  it("the database refuses rows written for another gym", async () => {
    const attempt = (fn: Parameters<typeof withGym>[1]) => expect(withGym(a.owner, fn)).rejects.toThrow();
    await attempt(({ tx }) => tx.insert(followUps).values({ gymId: b.gymId, memberId: victim.memberId, note: "x", createdBy: a.owner.userId }));
    // Right gym_id, but pointing at Gym B's member: stopped by the two-column foreign key.
    await attempt(({ tx }) => tx.insert(followUps).values({ gymId: a.gymId, memberId: victim.memberId, note: "x", createdBy: a.owner.userId }));
    await attempt(({ tx }) => tx.update(members).set({ gymId: a.gymId }).where(eq(members.id, victim.memberId)));
  });
  it("the same phone number may exist in both gyms", async () => {
    ok(await addMember(a, {}, { phone: victim.phone }));
    expect(errorOf(await addMember(a, {}, { phone: victim.phone }))).toBe("phoneTaken");
  });
});

describe("the owner permission check happens on the server", () => {
  it("blocks staff from owner actions", async () => {
    const w = (p: Parameters<typeof gymWrite>[1]) => gymWrite(b.staff, p, memberIdSchema, { id: victim.memberId }, async () => "ran");
    for (const p of ["members.archive", "payments.reverse", "memberships.cancel", "plans.manage", "settings.manage", "staff.manage"] as const) expect(errorOf(await w(p))).toBe("forbidden");
    await expect(gymRead(b.staff, "audit.view", async () => 1)).rejects.toThrow("forbidden");
    await expect(gymRead({ ...b.staff, role: "trainer" }, "members.view", async () => 1)).rejects.toThrow("forbidden");
  });
  it("lets staff add a member with a payment", async () => {
    ok(await addMember(b, { startDate: today }, {}, b.staff));
  });
});
