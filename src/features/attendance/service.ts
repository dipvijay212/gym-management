import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { attendance, members } from "@/db/schema";
import { memberOverview, type OverviewStatus } from "@/features/members/service";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import { audit, type GymContext } from "@/lib/tenant";
import { normalizePhone, optionalText, requiredText } from "@/lib/validation";

export const checkInSchema = z.object({
  /** Phone number, member code, or the text inside the member's QR code. */
  query: requiredText(100),
  override: z.boolean().default(false),
  overrideReason: optionalText(300),
});

export interface CheckInResult {
  outcome: "allowed" | "overridden" | "duplicate" | "denied";
  canOverride: boolean;
  lastCheckInAt: string | null;
  member: { id: string; name: string; code: string; hasPhoto: boolean; status: OverviewStatus; planName: string | null; endDate: string | null; due: number };
}

type Method = "phone" | "code" | "qr";

async function findMember(ctx: GymContext, query: string) {
  const phone = normalizePhone(query);
  const attempts: [Method, ReturnType<typeof eq>][] = [
    ["qr", eq(members.qrToken, query)],
    ["code", sql`upper(${members.code}) = upper(${query})`],
  ];
  if (/^[\d\s+-]+$/.test(query) && phone.length === 10) attempts.push(["phone", eq(members.phone, phone)]);
  for (const [method, match] of attempts) {
    // The lock makes two check-ins sent together run one after the other.
    const [row] = await ctx.tx.select().from(members).where(and(eq(members.gymId, ctx.actor.gymId), match)).for("update");
    if (row) return { method, member: row };
  }
  throw new AppError("memberNotFound", { query: "memberNotFound" });
}

export async function checkIn(ctx: GymContext, input: z.output<typeof checkInSchema>): Promise<CheckInResult> {
  const { method, member } = await findMember(ctx, input.query);
  if (member.archivedAt) throw new AppError("memberArchived");
  const overview = await memberOverview(ctx, member.id);
  const canOverride = ctx.actor.role === "owner" || ctx.gym.staffCanOverride;
  const [last] = await ctx.tx.select({ at: attendance.checkedInAt }).from(attendance)
    .where(and(eq(attendance.gymId, ctx.actor.gymId), eq(attendance.memberId, member.id)))
    .orderBy(desc(attendance.checkedInAt)).limit(1);
  const result = (outcome: CheckInResult["outcome"]): CheckInResult => ({
    outcome, canOverride, lastCheckInAt: last?.at.toISOString() ?? null,
    member: {
      id: member.id, name: member.name, code: member.code, hasPhoto: member.photoId !== null,
      status: overview.status, planName: overview.plan_name, endDate: overview.end_date, due: overview.due,
    },
  });

  if (last && Date.now() - last.at.getTime() < ctx.gym.duplicateCheckinMinutes * 60_000) return result("duplicate");
  const valid = overview.status === "active" || overview.status === "expiring";
  if (!valid) {
    if (!input.override) return result("denied");
    if (!canOverride) throw new AppError("forbidden");
    if (!input.overrideReason) throw new AppError("reasonNeeded", { overrideReason: "reasonNeeded" });
  }
  const [row] = await ctx.tx.insert(attendance).values({
    gymId: ctx.actor.gymId, memberId: member.id, membershipId: valid ? overview.membership_id : null, method,
    checkedInBy: ctx.actor.userId, overrideBy: valid ? null : ctx.actor.userId, overrideReason: valid ? null : input.overrideReason,
  }).returning({ id: attendance.id });
  if (!valid) await audit(ctx, "checkInOverridden", "attendance", row.id, { after: { member: member.code, reason: input.overrideReason } });
  return result(valid ? "allowed" : "overridden");
}

export interface AttendanceRow extends Record<string, unknown> {
  id: string; member_id: string; member_name: string; member_code: string; checked_in_at: string; method: Method;
  override_reason: string | null; by_name: string | null; total: number;
}
export async function listAttendance(ctx: GymContext, f: { q: string; from: string | null; to: string | null; kind: "normal" | "override" | null; memberId?: string; page: number }) {
  return toPage(await ctx.tx.execute<AttendanceRow>(sql`
    select a.id, a.member_id, m.name as member_name, m.code as member_code, a.checked_in_at, a.method, a.override_reason, u.name as by_name,
      (count(*) over())::int as total
    from attendance a join members m on m.gym_id = a.gym_id and m.id = a.member_id left join users u on u.id = a.checked_in_by
    where a.gym_id = ${ctx.actor.gymId}
      ${f.memberId ? sql`and a.member_id = ${f.memberId}` : sql``}
      ${f.q ? sql`and (m.name ilike ${like(f.q)} or m.phone like ${like(f.q)} or m.code ilike ${like(f.q)})` : sql``}
      ${f.from ? sql`and a.checked_in_at >= (${f.from}::date)::timestamp at time zone 'Asia/Kolkata'` : sql``}
      ${f.to ? sql`and a.checked_in_at < (${f.to}::date + 1)::timestamp at time zone 'Asia/Kolkata'` : sql``}
      ${f.kind === "override" ? sql`and a.override_by is not null` : f.kind === "normal" ? sql`and a.override_by is null` : sql``}
    order by a.checked_in_at desc limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}
