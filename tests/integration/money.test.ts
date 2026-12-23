import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { adminDb } from "@/db/client";
import { members, memberships, payments, plans } from "@/db/schema";
import { getDashboard } from "@/features/dashboard/service";
import { listMembers, memberOverview } from "@/features/members/service";
import { cancelMembership, cancelSchema, memberMemberships, nextStartDate, renewSchema, sellMembership } from "@/features/memberships/service";
import { collectPayment, collectSchema, getPayment, netCollection, refundPayment, refundSchema, voidPayment, voidSchema } from "@/features/payments/service";
import { planUpdateSchema, updatePlan } from "@/features/plans/service";
import { listRenewals } from "@/features/renewals/service";
import { addDays, membershipEndDate } from "@/lib/dates";
import { gymWrite, withGym } from "@/lib/tenant";
import { addMember, errorOf, makeGym, ok, saleInput, today, type TestGym } from "./helpers";

let g: TestGym;
beforeAll(async () => { g = await makeGym(); });

const renew = (memberId: string, extra = {}, gym = g) => gymWrite(gym.owner, "memberships.sell", renewSchema, { ...saleInput(gym, extra), memberId }, (c, { memberId: m, ...s }) => sellMembership(c, m, s));
const collect = (membershipId: string, amount: string, key = randomUUID() as string, extra = {}, gym = g) => gymWrite(gym.owner, "payments.collect", collectSchema, { membershipId, amountPaise: amount, method: "upi", idempotencyKey: key, ...extra }, collectPayment);
const voidIt = (paymentId: string) => gymWrite(g.owner, "payments.reverse", voidSchema, { paymentId, reason: "typed wrong" }, voidPayment);
const refund = (paymentId: string, amount: string, key = randomUUID() as string) => gymWrite(g.owner, "payments.reverse", refundSchema, { paymentId, amountPaise: amount, method: "cash", reason: "moved city", idempotencyKey: key }, refundPayment);
const overview = (id: string, gym = g) => withGym(gym.owner, (c) => memberOverview(c, id));
const history = (id: string) => withGym(g.owner, (c) => memberMemberships(c, id));

describe("dues", () => {
  it("part-payments reduce the balance; overpayment is blocked", async () => {
    const { memberId } = ok(await addMember(g, { paidPaise: "400", joiningFeePaise: "200", discountPaise: "100" }));
    const [m] = await history(memberId);
    expect(m).toMatchObject({ total: 110_000, paid: 40_000, due: 70_000, due_date: addDays(today, 7) });
    expect(errorOf(await collect(m.id, "700.01"))).toBe("overpayment");
    ok(await collect(m.id, "300", undefined, { dueDate: addDays(today, 3) }));
    expect((await history(memberId))[0]).toMatchObject({ due: 40_000, due_date: addDays(today, 3) });
    ok(await collect(m.id, "400"));
    expect((await history(memberId))[0].due).toBe(0);
    expect(errorOf(await collect(m.id, "1"))).toBe("overpayment");
  });
  it("blocks bad sales and saves nothing", async () => {
    const before = await adminDb().$count(members, eq(members.gymId, g.gymId));
    expect(errorOf(await addMember(g, { paidPaise: "1000.01" }))).toBe("overpayment");
    expect(errorOf(await addMember(g, { discountPaise: "1001" }))).toBe("discountTooMuch");
    expect(errorOf(await addMember(g, { paidPaise: "10", dueDate: "" }))).toBe("dueDateNeeded");
    expect(errorOf(await addMember(g, { paidPaise: "10", dueDate: addDays(today, -1) }))).toBe("dueDatePast");
    expect(await adminDb().$count(members, eq(members.gymId, g.gymId))).toBe(before);
  });
  it("two payments at the same moment cannot exceed the balance", async () => {
    const { memberId } = ok(await addMember(g, { paidPaise: "0" }));
    const [m] = await history(memberId);
    const results = await Promise.all(Array.from({ length: 5 }, () => collect(m.id, "600")));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await history(memberId))[0].due).toBe(40_000);
  });
  it("a double tap saves one payment", async () => {
    const { memberId } = ok(await addMember(g, { paidPaise: "0" }));
    const [m] = await history(memberId);
    const key = randomUUID();
    const [x, y] = await Promise.all([collect(m.id, "100", key), collect(m.id, "100", key)]);
    expect(ok(x).paymentId).toBe(ok(y).paymentId);
    expect((await history(memberId))[0].paid).toBe(10_000);
  });
});

describe("void and refund", () => {
  it("a void reopens the due; it cannot be repeated", async () => {
    const { memberId, paymentId } = ok(await addMember(g));
    ok(await voidIt(paymentId!));
    expect((await overview(memberId)).due).toBe(100_000);
    expect(errorOf(await voidIt(paymentId!))).toBe("alreadyVoided");
    expect(errorOf(await refund(paymentId!, "1"))).toBe("alreadyVoided");
  });
  it("refunds are capped, do not reopen the due, and block a void", async () => {
    const { memberId, paymentId } = ok(await addMember(g));
    ok(await refund(paymentId!, "600"));
    expect(errorOf(await refund(paymentId!, "400.01"))).toBe("refundTooMuch");
    ok(await refund(paymentId!, "400"));
    expect((await overview(memberId)).due).toBe(0);
    expect(errorOf(await voidIt(paymentId!))).toBe("voidAfterRefund");
  });
  it("payments can never be edited or deleted, even by the admin connection", async () => {
    await expect(adminDb().update(payments).set({ amountPaise: 1 }).where(eq(payments.gymId, g.gymId))).rejects.toThrow();
    await expect(adminDb().delete(payments).where(eq(payments.gymId, g.gymId))).rejects.toThrow();
  });
});

describe("receipt numbers", () => {
  it("20 people saving at once get 1 to 20, with no gaps or repeats", async () => {
    const gym = await makeGym("Receipts");
    const results = await Promise.all(Array.from({ length: 20 }, () => addMember(gym)));
    results.forEach(ok);
    const rows = await adminDb().select({ no: payments.receiptNo }).from(payments).where(eq(payments.gymId, gym.gymId));
    expect(rows.map((r) => r.no).sort((x, y) => x! - y!)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    // A failed save does not use up a number.
    expect((await addMember(gym, { paidPaise: "5000" })).ok).toBe(false);
    const { paymentId } = ok(await addMember(gym));
    expect((await withGym(gym.owner, (c) => getPayment(c, paymentId!)))?.receipt_no).toBe(21);
    const codes = await adminDb().select({ code: members.code }).from(members).where(eq(members.gymId, gym.gymId));
    expect(new Set(codes.map((c) => c.code)).size).toBe(21);
  });
  it("each receipt keeps the balance as it was then", async () => {
    const { memberId, paymentId } = ok(await addMember(g, { paidPaise: "300" }));
    const [m] = await history(memberId);
    const second = ok(await collect(m.id, "200"));
    const get = (id: string) => withGym(g.owner, (c) => getPayment(c, id));
    expect((await get(paymentId!))?.balance_after).toBe(70_000);
    expect((await get(second.paymentId))?.balance_after).toBe(50_000);
  });
});

describe("renewals and history", () => {
  it("an early renewal starts the next day and makes a new record", async () => {
    const { memberId } = ok(await addMember(g));
    const end = membershipEndDate(today, 1, "month");
    const start = await withGym(g.owner, (c) => nextStartDate(c, memberId));
    expect(start).toBe(addDays(end, 1));
    expect(errorOf(await renew(memberId, { startDate: end }))).toBe("membershipOverlap");
    ok(await renew(memberId, { startDate: start }));
    const rows = await history(memberId);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ start_date: start, status: "upcoming" });
    const saved = await adminDb().select().from(memberships).where(eq(memberships.memberId, memberId));
    expect(saved.find((r) => r.startDate === start)?.renewedFromId).toBe(rows[1].id);
  });
  it("two renewals at the same moment: only one is saved", async () => {
    const { memberId } = ok(await addMember(g, null));
    const results = await Promise.all([renew(memberId), renew(memberId)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
  it("editing a plan does not change old records", async () => {
    const gym = await makeGym("Plan edits");
    const { memberId } = ok(await addMember(gym));
    ok(await gymWrite(gym.owner, "plans.manage", planUpdateSchema, { id: gym.plan.id, name: "Yearly", durationValue: "12", durationUnit: "month", pricePaise: "9999" }, updatePlan));
    const [row] = await adminDb().select().from(memberships).where(eq(memberships.memberId, memberId));
    expect(row).toMatchObject({ planName: "Monthly", pricePaise: 100_000, durationValue: 1, endDate: membershipEndDate(today, 1, "month") });
  });
  it("cancelling clears dues and frees the dates", async () => {
    const { memberId } = ok(await addMember(g, { paidPaise: "0" }));
    const [m] = await history(memberId);
    ok(await gymWrite(g.owner, "memberships.cancel", cancelSchema, { membershipId: m.id, reason: "wrong plan" }, cancelMembership));
    expect(await overview(memberId)).toMatchObject({ status: "cancelled", due: 0 });
    expect(errorOf(await collect(m.id, "1"))).toBe("membershipCancelled");
    ok(await renew(memberId));
    expect((await overview(memberId)).status).toBe("active");
  });
});

describe("status and matching numbers", () => {
  it("status changes on the right days", async () => {
    const rows = await adminDb().execute<{ s: string }>(sql`
      select membership_status('2026-01-10', '2026-02-09', null, d::date) as s
      from unnest(array['2026-01-09','2026-01-10','2026-02-01','2026-02-02','2026-02-09','2026-02-10']) as d`);
    expect([...rows].map((r) => r.s)).toEqual(["upcoming", "active", "active", "expiring", "expiring", "expired"]);
  });
  it("dashboard numbers equal the lists they open", async () => {
    const gym = await makeGym("Numbers");
    // A 30-day plan can end on any date; a 1-month plan cannot (nothing ends on 30 Dec, for example).
    await adminDb().update(plans).set({ durationValue: 30, durationUnit: "day" }).where(eq(plans.gymId, gym.gymId));
    const ends = (daysFromNow: number) => addDays(today, daysFromNow - 29);
    ok(await addMember(gym));
    ok(await addMember(gym, { startDate: ends(0), paidPaise: "250" }));
    ok(await addMember(gym, { startDate: ends(7) }));
    ok(await addMember(gym, { startDate: ends(8) }));
    ok(await addMember(gym, { startDate: ends(-1) }));
    ok(await addMember(gym, { startDate: addDays(today, 5) }));
    // Ending today but already renewed: active, not "expiring".
    const renewed = ok(await addMember(gym, { startDate: ends(0) }));
    ok(await renew(renewed.memberId, { startDate: addDays(today, 1) }, gym));
    ok(await addMember(gym, null, { joinedOn: "2020-01-01" }));
    await withGym(gym.owner, async (c) => {
      const d = await getDashboard(c);
      const memberCount = async (status: "current" | "expired" | "upcoming" | "none") => (await listMembers(c, { q: "", status, joinedFrom: null, joinedTo: null, page: 1 })).total;
      const tab = async (t: "week" | "today" | "expired" | "dues") => (await listRenewals(c, { tab: t, q: "", followUp: null, page: 1 })).total;
      expect(d).toMatchObject({ current: 5, week: 2, expired: 1, dues: 1, total_due: 75_000, joined: 7 });
      expect(d.today).toBe(today);
      expect([await memberCount("current"), await tab("week"), await tab("expired"), await tab("dues"), await tab("today")]).toEqual([5, 2, 1, 1, 1]);
      expect([await memberCount("upcoming"), await memberCount("none")]).toEqual([1, 1]);
      expect(d.todayCollection).toBe(725_000);
      expect(d.collection?.month).toBe(await netCollection(c, { q: "", method: null, type: null, from: d.month.from, to: d.month.to }));
      expect(d.collection?.chart).toHaveLength(6);
    });
    expect(await withGym(gym.staff, async (c) => (await getDashboard(c)).collection)).toBeNull();
  });
});
