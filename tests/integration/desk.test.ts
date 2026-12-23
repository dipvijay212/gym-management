import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { adminDb } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { attendance, gyms, members, users } from "@/db/schema";
import { checkIn, checkInSchema } from "@/features/attendance/service";
import { importSchema, previewImport, runImport } from "@/features/import/service";
import { memberIdSchema, memberOverview, setArchived } from "@/features/members/service";
import { getGym, listGyms, recordGymPayment, recordPaymentSchema, saasPlanSchema, saveSaasPlan, setSuspended, voidGymPayment } from "@/features/saas/service";
import { createStaff, newStaffSchema } from "@/features/staff/service";
import { netCollection } from "@/features/payments/service";
import { addDays, membershipEndDate } from "@/lib/dates";
import { allowHit } from "@/lib/rate-limit";
import { gymRead, gymWrite, withGym, type Actor } from "@/lib/tenant";
import { addMember, errorOf, makeGym, newPhone, ok, setSubscriptionEnd, today, type TestGym } from "./helpers";

const scan = (g: TestGym, query: string, extra = {}, actor: Actor = g.staff) => gymWrite(actor, "attendance.checkin", checkInSchema, { query, ...extra }, checkIn);
const row = async (id: string) => (await adminDb().select().from(members).where(eq(members.id, id)))[0];

describe("check-in", () => {
  it("works by phone, code and QR, and blocks repeats", async () => {
    const g = await makeGym();
    const m = await row(ok(await addMember(g, { paidPaise: "400" })).memberId);
    const first = ok(await scan(g, `+91 ${m.phone}`));
    expect(first).toMatchObject({ outcome: "allowed", member: { name: m.name, due: 60_000, endDate: membershipEndDate(today, 1, "month") } });
    expect(ok(await scan(g, m.code.toLowerCase())).outcome).toBe("duplicate");
    await adminDb().update(gyms).set({ duplicateCheckinMinutes: 0 }).where(eq(gyms.id, g.gymId));
    expect(ok(await scan(g, m.qrToken)).outcome).toBe("allowed");
    const methods = await adminDb().select({ m: attendance.method }).from(attendance).where(eq(attendance.memberId, m.id));
    expect(methods.map((x) => x.m).sort()).toEqual(["phone", "qr"]);
    expect(errorOf(await scan(g, "9999999999"))).toBe("memberNotFound");
  });
  it("simultaneous scans save one visit", async () => {
    const g = await makeGym();
    const m = await row(ok(await addMember(g)).memberId);
    const outcomes = (await Promise.all(Array.from({ length: 5 }, () => scan(g, m.phone)))).map((r) => ok(r).outcome).sort();
    expect(outcomes).toEqual(["allowed", "duplicate", "duplicate", "duplicate", "duplicate"]);
  });
  it("expired members need an override with a reason, from someone allowed to give it", async () => {
    const g = await makeGym();
    const m = await row(ok(await addMember(g, { startDate: addDays(today, -60) })).memberId);
    expect(ok(await scan(g, m.phone))).toMatchObject({ outcome: "denied", canOverride: true });
    expect(await adminDb().$count(attendance, eq(attendance.memberId, m.id))).toBe(0);
    expect(errorOf(await scan(g, m.phone, { override: true }))).toBe("reasonNeeded");
    await adminDb().update(gyms).set({ staffCanOverride: false }).where(eq(gyms.id, g.gymId));
    expect(errorOf(await scan(g, m.phone, { override: true, overrideReason: "paying today" }))).toBe("forbidden");
    expect(ok(await scan(g, m.phone, { override: true, overrideReason: "paying today" }, g.owner)).outcome).toBe("overridden");
  });
});

describe("gym subscription", () => {
  const admin = async () => (await adminDb().insert(users).values({ name: "Admin", email: `${randomUUID()}@test.local`, isSuperAdmin: true }).returning())[0].id;
  it("goes grace, then read-only, and a payment restores access", async () => {
    const g = await makeGym();
    await setSubscriptionEnd(g.gymId, addDays(today, -7));
    ok(await addMember(g));
    await setSubscriptionEnd(g.gymId, addDays(today, -8));
    expect(errorOf(await addMember(g))).toBe("readOnly");
    expect(await gymRead(g.owner, "members.view", async (c) => c.access.state)).toBe("readonly");

    const actor = await admin();
    const plan = await saveSaasPlan(actor, saasPlanSchema.parse({ name: `Small ${randomUUID()}`, memberLimit: "2", pricePaise: "999", durationMonths: "1" }));
    const pay = () => recordGymPayment(actor, recordPaymentSchema.parse({ gymId: g.gymId, saasPlanId: plan.id, amountPaise: "999", method: "upi", paidOn: today }));
    const { endsOn } = await pay();
    expect(endsOn).toBe(membershipEndDate(today, 1, "month"));
    ok(await addMember(g));
    expect(errorOf(await addMember(g))).toBe("memberLimit");
    // Paying early adds time after the current period.
    expect((await pay()).endsOn).toBe(membershipEndDate(addDays(endsOn, 1), 1, "month"));
    const latest = (await getGym(g.gymId))!.history[0];
    await voidGymPayment(actor, { gymId: g.gymId, subscriptionId: latest.id, reason: "typed twice" });
    expect((await getGym(g.gymId))!.access.endsOn).toBe(endsOn);
  });
  it("two people cannot both take the last place", async () => {
    const g = await makeGym();
    await adminDb().execute(sql`update gym_subscriptions set member_limit = 3 where gym_id = ${g.gymId}`);
    const results = await Promise.all(Array.from({ length: 6 }, () => addMember(g)));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    const first = ok(results.find((r) => r.ok)!).memberId;
    const archive = (value: boolean) => gymWrite(g.owner, "members.archive", memberIdSchema, { id: first }, (c, v) => setArchived(c, v.id, value));
    ok(await archive(true));
    ok(await addMember(g));
    expect(errorOf(await archive(false))).toBe("memberLimit");
  });
  it("suspension blocks reading and writing, and is reversible", async () => {
    const g = await makeGym();
    const actor = await admin();
    await setSuspended(actor, g.gymId, "unpaid");
    expect(errorOf(await addMember(g))).toBe("suspended");
    await expect(gymRead(g.owner, "members.view", async () => 1)).rejects.toThrow("suspended");
    await setSuspended(actor, g.gymId, null);
    ok(await addMember(g));
  });
  it("the Super Admin list shows the same state the gym gets", async () => {
    for (const [offset, state] of [[5, "trial"], [0, "trial"], [-1, "grace"], [-7, "grace"], [-8, "readonly"]] as const) {
      const g = await makeGym(`State ${randomUUID()}`);
      await setSubscriptionEnd(g.gymId, addDays(today, offset));
      const { name } = (await getGym(g.gymId))!.gym;
      expect((await listGyms({ q: name, state: null, page: 1 })).rows[0].state).toBe(state);
      expect(await withGym(g.owner, async (c) => c.access.state)).toBe(state);
    }
  });
});

describe("import", () => {
  it("imports good rows, reports bad ones, and keeps old money out of collection", async () => {
    const g = await makeGym();
    const existing = await row(ok(await addMember(g, null)).memberId);
    const [p1, p2] = [newPhone(), newPhone()];
    const end = addDays(today, 5);
    const dmy = end.split("-").reverse().join("/");
    const input = {
      mapping: { name: 0, phone: 1, planName: 2, endDate: 3, duePaise: 4 },
      rows: [
        ["Ravi", p1, "monthly", dmy, "250"], ["Sita", `+91${p2}`, "", "", ""], ["", newPhone(), "", "", ""], ["Dup", existing.phone, "", "", ""],
        ["Twice", p1, "", "", ""], ["Bad plan", newPhone(), "Gold", dmy, ""], ["Bad date", newPhone(), "Monthly", "31/02/2026", ""], ["Big due", newPhone(), "Monthly", dmy, "5000"],
      ],
    };
    const preview = ok(await gymWrite(g.staff, "members.import", importSchema, input, previewImport));
    expect(preview.valid).toBe(2);
    expect(preview.rows.map((r) => r.problems[0]?.error)).toEqual([undefined, undefined, "required", "phoneTaken", "phoneTwice", "planUnknown", "dateInvalid", "dueTooMuch"]);
    const done = ok(await gymWrite(g.staff, "members.import", importSchema, input, runImport));
    expect([done.imported, done.failed.length]).toEqual([2, 6]);
    const [ravi] = await adminDb().select().from(members).where(sql`gym_id = ${g.gymId} and phone = ${p1}`);
    await withGym(g.owner, async (c) => {
      expect(await memberOverview(c, ravi.id)).toMatchObject({ status: "expiring", end_date: end, due: 25_000 });
      expect(await netCollection(c, { q: "", method: null, type: null, from: null, to: null })).toBe(0);
    });
    expect(ok(await gymWrite(g.staff, "members.import", importSchema, input, runImport)).imported).toBe(0);
  });
});

describe("accounts", () => {
  it("one email has one login", async () => {
    const g = await makeGym();
    const add = (email: string) => gymWrite(g.owner, "staff.manage", newStaffSchema, { name: "Neha", email }, createStaff);
    const email = `${randomUUID()}@test.local`;
    ok(await add(email));
    expect(errorOf(await add(email.toUpperCase()))).toBe("emailTaken");
  });
  it("the rate limit counts correctly under load", async () => {
    const key = randomUUID();
    const hits = await Promise.all(Array.from({ length: 10 }, () => allowHit(key, 4, 60)));
    expect(hits.filter(Boolean)).toHaveLength(4);
  });
});

describe("Supabase", () => {
  it("migrations work without superuser rights, and the public API roles see nothing", async () => {
    const root = postgres("postgres://postgres:postgres@127.0.0.1:54329/postgres", { max: 1, onnotice: () => {} });
    await root.unsafe(`drop database if exists gym_supabase with (force)`);
    // Same shape as Supabase's "postgres" role: not a superuser, but may create roles and bypass RLS.
    await root.unsafe(`do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'sb_admin') then create role sb_admin login password 'x' createrole createdb bypassrls; end if;
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
    end $$`);
    await root.unsafe(`grant app_user, anon, authenticated to sb_admin with admin option`);
    await root.unsafe(`create database gym_supabase owner sb_admin`);
    await root.end();
    const url = "127.0.0.1:54329/gym_supabase";
    const db = postgres(`postgres://sb_admin:x@${url}`, { max: 1, onnotice: () => {} });
    await db.unsafe(`alter default privileges in schema public grant all on tables to anon, authenticated`);
    await runMigrations(`postgres://sb_admin:x@${url}`, `postgres://app_user:app_password@${url}`);
    const open = await db`select grantee, table_name from information_schema.role_table_grants where grantee in ('anon', 'authenticated') and table_schema = 'public'`;
    expect([...open]).toEqual([]);
    const noRls = await db`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`;
    expect([...noRls]).toEqual([]);
    await db.end();
  });
});
