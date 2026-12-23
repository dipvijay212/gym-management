import { and, eq, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { gyms, members } from "@/db/schema";
import { saleSchema, sellMembership } from "@/features/memberships/service";
import { memberCode, nextNumber } from "@/lib/counters";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import { audit, type GymContext } from "@/lib/tenant";
import { dateString, id, mobile, msg, optionalDate, optionalEmail, optionalMobile, optionalText, requiredText } from "@/lib/validation";

export const memberSchema = z.object({
  name: requiredText(100),
  phone: mobile,
  email: optionalEmail,
  gender: z.preprocess((v) => (v ? v : null), z.enum(["male", "female", "other"], { error: msg("invalid") }).nullable()),
  dateOfBirth: optionalDate,
  address: optionalText(300),
  emergencyName: optionalText(100),
  emergencyPhone: optionalMobile,
  joinedOn: dateString,
  notes: optionalText(1000),
});
export type MemberInput = z.output<typeof memberSchema>;
export const newMemberSchema = z.object({ member: memberSchema, sale: saleSchema.nullable() });
export const updateMemberSchema = memberSchema.extend({ id });
export const memberIdSchema = z.object({ id });

export const newQrToken = () => randomBytes(16).toString("base64url");

/** Counts non-archived members. Locks the gym row so two people cannot both take the last place. */
export async function checkMemberLimit(ctx: GymContext, adding: number) {
  if (ctx.memberLimit === null) return;
  await ctx.tx.select({ id: gyms.id }).from(gyms).where(eq(gyms.id, ctx.actor.gymId)).for("update");
  const [row] = await ctx.tx.execute<{ n: number }>(sql`select count(*)::int as n from members where gym_id = ${ctx.actor.gymId} and archived_at is null`);
  if (row.n + adding > ctx.memberLimit) throw new AppError("memberLimit");
}

async function checkPhone(ctx: GymContext, phone: string, exceptId?: string) {
  const [other] = await ctx.tx.select({ id: members.id, archivedAt: members.archivedAt }).from(members)
    .where(and(eq(members.gymId, ctx.actor.gymId), eq(members.phone, phone)));
  if (!other || other.id === exceptId) return;
  const key = other.archivedAt ? "phoneTakenArchived" : "phoneTaken";
  throw new AppError(key, { phone: key });
}

function checkDates(ctx: GymContext, input: MemberInput) {
  if (input.dateOfBirth && input.dateOfBirth > ctx.today) throw new AppError("checkFields", { dateOfBirth: "dateInvalid" });
}

export async function createMember(ctx: GymContext, input: z.output<typeof newMemberSchema>) {
  checkDates(ctx, input.member);
  await checkMemberLimit(ctx, 1);
  await checkPhone(ctx, input.member.phone);
  const code = memberCode(ctx.gym.memberCodePrefix, await nextNumber(ctx, "member_code"));
  const [row] = await ctx.tx.insert(members).values({
    ...input.member, gymId: ctx.actor.gymId, code, qrToken: newQrToken(), createdBy: ctx.actor.userId,
  }).returning({ id: members.id });
  await audit(ctx, "memberCreated", "member", row.id, { after: { code, name: input.member.name } });
  const sale = input.sale ? await sellMembership(ctx, row.id, input.sale) : null;
  return { memberId: row.id, paymentId: sale?.paymentId ?? null };
}

export async function getMemberRecord(ctx: GymContext, memberId: string) {
  const [row] = await ctx.tx.select().from(members).where(and(eq(members.gymId, ctx.actor.gymId), eq(members.id, memberId)));
  return row ?? null;
}

export async function updateMember(ctx: GymContext, { id: memberId, ...input }: z.output<typeof updateMemberSchema>) {
  checkDates(ctx, input);
  const before = await getMemberRecord(ctx, memberId);
  if (!before) throw new AppError("notFound");
  await checkPhone(ctx, input.phone, memberId);
  await ctx.tx.update(members).set(input).where(and(eq(members.gymId, ctx.actor.gymId), eq(members.id, memberId)));
  const changed = (Object.keys(input) as (keyof typeof input)[]).filter((k) => before[k] !== input[k]);
  await audit(ctx, "memberUpdated", "member", memberId, {
    before: Object.fromEntries(changed.map((k) => [k, before[k]])), after: Object.fromEntries(changed.map((k) => [k, input[k]])),
  });
  return { id: memberId };
}

export async function setMemberPhoto(ctx: GymContext, memberId: string, photoId: string | null) {
  const before = await getMemberRecord(ctx, memberId);
  if (!before) throw new AppError("notFound");
  await ctx.tx.update(members).set({ photoId }).where(and(eq(members.gymId, ctx.actor.gymId), eq(members.id, memberId)));
  return { previousPhotoId: before.photoId };
}

export async function setArchived(ctx: GymContext, memberId: string, archived: boolean) {
  const before = await getMemberRecord(ctx, memberId);
  if (!before) throw new AppError("notFound");
  if (Boolean(before.archivedAt) === archived) return { id: memberId };
  if (!archived) await checkMemberLimit(ctx, 1);
  await ctx.tx.update(members).set({ archivedAt: archived ? new Date() : null })
    .where(and(eq(members.gymId, ctx.actor.gymId), eq(members.id, memberId)));
  await audit(ctx, archived ? "memberArchived" : "memberRestored", "member", memberId);
  return { id: memberId };
}

export type OverviewStatus = "none" | "upcoming" | "active" | "expiring" | "expired" | "cancelled";
/** "current" = active + expiring: everyone who can train today. */
export const MEMBER_FILTERS = ["current", "active", "expiring", "upcoming", "expired", "cancelled", "none", "archived"] as const;
export type MemberFilter = (typeof MEMBER_FILTERS)[number];

export interface MemberListRow extends Record<string, unknown> {
  id: string; code: string; name: string; phone: string; has_photo: boolean; status: OverviewStatus;
  plan_name: string | null; end_date: string | null; due: number; total: number;
}
export async function listMembers(ctx: GymContext, f: { q: string; status: MemberFilter | null; joinedFrom: string | null; joinedTo: string | null; page: number }) {
  return toPage(await ctx.tx.execute<MemberListRow>(sql`
    select m.id, m.code, m.name, m.phone, m.photo_id is not null as has_photo, o.status, o.plan_name,
      o.end_date::text as end_date, o.due_paise::float8 as due, (count(*) over())::int as total
    from members m join member_overview(${ctx.today}::date) o on o.member_id = m.id
    where m.gym_id = ${ctx.actor.gymId}
      and ${f.status === "archived" ? sql`m.archived_at is not null` : sql`m.archived_at is null`}
      ${f.status === "current" ? sql`and o.status in ('active', 'expiring')` : f.status && f.status !== "archived" ? sql`and o.status = ${f.status}` : sql``}
      ${f.q ? sql`and (m.name ilike ${like(f.q)} or m.phone like ${like(f.q)} or m.code ilike ${like(f.q)})` : sql``}
      ${f.joinedFrom ? sql`and m.joined_on >= ${f.joinedFrom}` : sql``}
      ${f.joinedTo ? sql`and m.joined_on <= ${f.joinedTo}` : sql``}
    order by lower(m.name), m.code limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}

export interface Overview extends Record<string, unknown> {
  status: OverviewStatus; membership_id: string | null; plan_name: string | null; start_date: string | null;
  end_date: string | null; last_end_date: string | null; due: number; next_due_date: string | null;
}
export async function memberOverview(ctx: GymContext, memberId: string): Promise<Overview> {
  const [row] = await ctx.tx.execute<Overview>(sql`
    select status, membership_id, plan_name, start_date::text as start_date, end_date::text as end_date,
      last_end_date::text as last_end_date, due_paise::float8 as due, next_due_date::text as next_due_date
    from member_overview(${ctx.today}::date) where member_id = ${memberId}`);
  if (!row) throw new AppError("notFound");
  return row;
}
