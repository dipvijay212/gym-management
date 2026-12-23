/** Demo data for local development: 2 gyms with 50 members each, in mixed statuses. */
import "./load-env";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { adminDb } from "../src/db/client";
import { accounts, attendance, followUps, gymCounters, gyms, gymUsers, members, memberships, payments, plans, saasPlans, users } from "../src/db/schema";
import { newQrToken } from "../src/features/members/service";
import { createGym, setupSchema } from "../src/features/saas/service";
import { memberCode } from "../src/lib/counters";
import { addDays, financialYear, membershipEndDate, todayIst } from "../src/lib/dates";

const PASSWORD = "password123";
const today = todayIst();
let seed = 42;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
const between = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
const at = (day: string, hour: number) => new Date(`${day}T${String(hour).padStart(2, "0")}:${String(between(0, 59)).padStart(2, "0")}:00+05:30`);

const FIRST = ["Aarav", "Priya", "Rohan", "Sneha", "Imran", "Kavya", "Arjun", "Meera", "Farhan", "Divya", "Karan", "Ananya", "Vikram", "Pooja", "Joseph", "Lakshmi", "Suresh", "Ritu", "Harpreet", "Nisha"];
const LAST = ["Sharma", "Patil", "Khan", "Iyer", "Reddy", "Singh", "Das", "Nair", "Mehta", "Fernandes", "Gupta", "Joshi"];

async function user(name: string, email: string, isSuperAdmin = false) {
  const db = adminDb();
  const [u] = await db.insert(users).values({ name, email, isSuperAdmin }).returning();
  await db.insert(accounts).values({ userId: u.id, accountId: u.id, providerId: "credential", password: await hashPassword(PASSWORD) });
  return u.id;
}

async function seedGym(n: number, name: string, city: string, state: string, pincode: string) {
  const db = adminDb();
  const ownerId = await user(`Owner ${n}`, `owner${n}@example.com`);
  const staffId = await user(`Staff ${n}`, `staff${n}@example.com`);
  const { gymId } = await createGym(ownerId, setupSchema.parse({
    gym: { name, address: `${between(1, 99)} Station Road`, city, state, pincode, phone: `98${between(10_000_000, 99_999_999)}`, gstin: n === 1 ? "27AAPFU0939F1ZV" : "" },
    plan: { name: "30 Days", durationValue: "30", durationUnit: "day", pricePaise: "1200", joiningFeePaise: "0" },
  }));
  await db.insert(gymUsers).values({ gymId, userId: staffId, role: "staff" });
  await db.insert(plans).values([
    { gymId, name: "Monthly", durationValue: 1, durationUnit: "month", pricePaise: 150_000, joiningFeePaise: 50_000 },
    { gymId, name: "Quarterly", durationValue: 3, durationUnit: "month", pricePaise: 400_000, joiningFeePaise: 50_000 },
    { gymId, name: "Yearly", durationValue: 12, durationUnit: "month", pricePaise: 1_400_000, joiningFeePaise: 0 },
  ]);
  const list = await db.select().from(plans).where(eq(plans.gymId, gymId));
  const plan = (x: string) => list.find((p) => p.name === x)!;
  const [gym] = await db.select().from(gyms).where(eq(gyms.id, gymId));

  const newMembers: (typeof members.$inferInsert)[] = [];
  const newMemberships: (typeof memberships.$inferInsert)[] = [];
  const newPayments: (typeof payments.$inferInsert)[] = [];
  const visits: (typeof attendance.$inferInsert)[] = [];
  const notes: (typeof followUps.$inferInsert)[] = [];

  for (let i = 0; i < 50; i++) {
    const memberId = randomUUID();
    const kind = i % 10; // 0-3 active, 4 ends within 7 days, 5 ends today, 6-7 expired, 8 upcoming, 9 cancelled or no plan
    const chain: { plan: (typeof list)[number]; start: string; cancelled?: boolean }[] = [];
    if (kind <= 3) chain.push({ plan: plan(pick(["Monthly", "Quarterly", "Yearly"])), start: addDays(today, -between(0, 18)) });
    else if (kind === 4) chain.push({ plan: plan("30 Days"), start: addDays(today, between(1, 7) - 29) });
    else if (kind === 5) chain.push({ plan: plan("30 Days"), start: addDays(today, -29) });
    else if (kind <= 7) chain.push({ plan: plan("30 Days"), start: addDays(today, -29 - between(1, 60)) });
    else if (kind === 8) chain.push({ plan: plan("Monthly"), start: addDays(today, between(1, 6)) });
    else if (i % 20 === 9) chain.push({ plan: plan("Monthly"), start: addDays(today, -5), cancelled: true });
    // Earlier 30-day memberships, so members have history and the chart has six months of data.
    if (kind <= 7) for (let k = between(0, 4); k > 0; k--) chain.unshift({ plan: plan("30 Days"), start: addDays(chain[0].start, -30) });

    const first = chain[0]?.start ?? today;
    const joinedOn = first > today ? today : first;
    newMembers.push({
      id: memberId, gymId, code: memberCode(gym.memberCodePrefix, i + 1), name: `${pick(FIRST)} ${pick(LAST)}`, phone: String(9_000_000_000 + n * 100_000 + i * 37),
      gender: pick(["male", "female"] as const), dateOfBirth: `${between(1975, 2006)}-0${between(1, 9)}-1${between(0, 9)}`, joinedOn, qrToken: newQrToken(), createdBy: staffId, createdAt: at(joinedOn, 9),
    });
    let previous: string | null = null;
    chain.forEach((c, k) => {
      const id = randomUUID();
      const soldOn = c.start > today ? today : c.start;
      const total = c.plan.pricePaise;
      const last = k === chain.length - 1;
      const paid = last && i % 7 === 3 ? Math.round(total / 200) * 100 : last && i % 25 === 12 ? 0 : total;
      const rate = gym.gstEnabled ? gym.gstRateBp : 0;
      newMemberships.push({
        id, gymId, memberId, planId: c.plan.id, planName: c.plan.name, durationValue: c.plan.durationValue, durationUnit: c.plan.durationUnit, pricePaise: total, totalPaise: total,
        gstRateBp: rate, gstPaise: total - Math.round((total * 10_000) / (10_000 + rate)), startDate: c.start, endDate: membershipEndDate(c.start, c.plan.durationValue, c.plan.durationUnit),
        dueDate: paid < total ? addDays(soldOn, 7) : null, renewedFromId: previous, createdBy: staffId, createdAt: at(soldOn, 10),
        ...(c.cancelled ? { cancelledAt: new Date(), cancelledBy: ownerId, cancelReason: "Moved to another city" } : {}),
      });
      previous = id;
      if (paid > 0) newPayments.push({ gymId, memberId, membershipId: id, type: "payment", amountPaise: paid, method: pick(["cash", "upi", "upi", "card", "bank"] as const), paidOn: soldOn, collectedBy: staffId, createdAt: at(soldOn, 10) });
      const end = membershipEndDate(c.start, c.plan.durationValue, c.plan.durationUnit);
      for (let d = c.start; d <= end && d < today && !c.cancelled; d = addDays(d, between(1, 4))) visits.push({ gymId, memberId, membershipId: id, checkedInAt: at(d, between(6, 20)), method: pick(["phone", "code", "qr"] as const), checkedInBy: staffId });
    });
    if (kind >= 4 && kind <= 7 && i % 3 === 0) notes.push({ gymId, memberId, note: pick(["Will renew after salary", "Asked to call back", "Travelling this week"]), nextFollowUpOn: addDays(today, between(0, 4)), createdBy: staffId, createdAt: at(addDays(today, -1), 11) });
  }

  // Receipt numbers follow the payment dates and restart each financial year.
  const counters = new Map<string, number>();
  newPayments.sort((x, y) => (x.createdAt as Date).getTime() - (y.createdAt as Date).getTime());
  for (const p of newPayments) {
    p.receiptPeriod = financialYear(p.paidOn);
    p.receiptNo = (counters.get(p.receiptPeriod) ?? 0) + 1;
    counters.set(p.receiptPeriod, p.receiptNo);
  }
  await db.transaction(async (tx) => {
    await tx.insert(members).values(newMembers);
    await tx.insert(memberships).values(newMemberships);
    await tx.insert(payments).values(newPayments);
    await tx.insert(attendance).values(visits);
    await tx.insert(followUps).values(notes);
    await tx.insert(gymCounters).values([{ gymId, name: "member_code", period: "", lastValue: 50 }, ...[...counters].map(([period, lastValue]) => ({ gymId, name: "receipt", period, lastValue }))]);
  });
}

async function main() {
  const host = new URL(process.env.DATABASE_ADMIN_URL!).hostname;
  if (host !== "127.0.0.1" && host !== "localhost") throw new Error("Seed data has known passwords, so it only runs on the local database.");
  const db = adminDb();
  if ((await db.select({ id: users.id }).from(users).where(eq(users.email, "owner1@example.com"))).length) return console.log("Seed data is already there");
  await user("Super Admin", "admin@example.com", true);
  await db.insert(saasPlans).values([
    { name: "Starter", memberLimit: 100, pricePaise: 49_900, durationMonths: 1 },
    { name: "Growth", memberLimit: 500, pricePaise: 99_900, durationMonths: 1 },
    { name: "Growth Yearly", memberLimit: 500, pricePaise: 999_900, durationMonths: 12 },
  ]);
  await seedGym(1, "Iron Temple Fitness", "Pune", "Maharashtra", "411001");
  await seedGym(2, "Shakti Gym", "Jaipur", "Rajasthan", "302001");
  console.log(`Added 2 gyms with 50 members each.\nPassword for every login: ${PASSWORD}\n  admin@example.com (Super Admin)\n  owner1@example.com, staff1@example.com\n  owner2@example.com, staff2@example.com`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
