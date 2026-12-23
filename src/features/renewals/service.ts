import { sql } from "drizzle-orm";
import { z } from "zod";
import { followUps } from "@/db/schema";
import { getMemberRecord, type OverviewStatus } from "@/features/members/service";
import { addDays } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import type { GymContext } from "@/lib/tenant";
import { id, optionalDate, requiredText } from "@/lib/validation";

export const RENEWAL_TABS = ["week", "today", "expired", "dues"] as const;
export type RenewalTab = (typeof RENEWAL_TABS)[number];
export const followUpSchema = z.object({ memberId: id, note: requiredText(500), nextFollowUpOn: optionalDate });

/** One rule per tab, shared by the list, the tab counts and the dashboard, so the numbers always match. */
function tabWhere(ctx: GymContext, tab: RenewalTab) {
  switch (tab) {
    case "week": return sql`o.status = 'expiring' and o.end_date <= ${addDays(ctx.today, 7)}`;
    case "today": return sql`o.status = 'expiring' and o.end_date = ${ctx.today}`;
    case "expired": return sql`o.status = 'expired'`;
    case "dues": return sql`o.due_paise > 0`;
  }
}

export interface RenewalRow extends Record<string, unknown> {
  id: string; name: string; code: string; phone: string; has_photo: boolean; status: OverviewStatus; plan_name: string | null;
  end_date: string | null; due: number; next_due_date: string | null; due_membership_id: string | null; due_membership_amount: number | null;
  last_note: string | null; last_note_at: string | null; next_follow_up_on: string | null; total: number;
}

export async function listRenewals(ctx: GymContext, f: { tab: RenewalTab; q: string; followUp: "due" | "none" | null; page: number }) {
  return toPage(await ctx.tx.execute<RenewalRow>(sql`
    select m.id, m.name, m.code, m.phone, m.photo_id is not null as has_photo, o.status, o.plan_name, o.end_date::text as end_date,
      o.due_paise::float8 as due, o.next_due_date::text as next_due_date, d.id as due_membership_id, d.due_paise::float8 as due_membership_amount,
      fu.note as last_note, fu.created_at as last_note_at, fu.next_follow_up_on::text as next_follow_up_on, (count(*) over())::int as total
    from members m
    join member_overview(${ctx.today}::date) o on o.member_id = m.id
    left join lateral (
      select b.id, b.due_paise from membership_balances b
      where b.gym_id = m.gym_id and b.member_id = m.id and b.due_paise > 0 order by b.start_date limit 1
    ) d on true
    left join lateral (
      select note, created_at, next_follow_up_on from follow_ups x
      where x.gym_id = m.gym_id and x.member_id = m.id order by x.created_at desc limit 1
    ) fu on true
    where m.gym_id = ${ctx.actor.gymId} and m.archived_at is null and ${tabWhere(ctx, f.tab)}
      ${f.q ? sql`and (m.name ilike ${like(f.q)} or m.phone like ${like(f.q)} or m.code ilike ${like(f.q)})` : sql``}
      ${f.followUp === "due" ? sql`and fu.next_follow_up_on <= ${ctx.today}` : f.followUp === "none" ? sql`and fu.note is null` : sql``}
    order by ${f.tab === "expired" ? sql`o.end_date desc` : f.tab === "dues" ? sql`o.next_due_date asc nulls last` : sql`o.end_date asc`}, lower(m.name), m.id
    limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}

export async function renewalCounts(ctx: GymContext) {
  const [row] = await ctx.tx.execute<{ week: number; today: number; expired: number; dues: number; current: number; total_due: number }>(sql`
    select count(*) filter (where ${tabWhere(ctx, "week")})::int as week, count(*) filter (where ${tabWhere(ctx, "today")})::int as today,
      count(*) filter (where ${tabWhere(ctx, "expired")})::int as expired, count(*) filter (where ${tabWhere(ctx, "dues")})::int as dues,
      count(*) filter (where o.status in ('active', 'expiring'))::int as current, coalesce(sum(o.due_paise), 0)::float8 as total_due
    from members m join member_overview(${ctx.today}::date) o on o.member_id = m.id
    where m.gym_id = ${ctx.actor.gymId} and m.archived_at is null`);
  return row;
}

export async function addFollowUp(ctx: GymContext, input: z.output<typeof followUpSchema>) {
  if (!(await getMemberRecord(ctx, input.memberId))) throw new AppError("notFound");
  if (input.nextFollowUpOn && input.nextFollowUpOn < ctx.today) throw new AppError("checkFields", { nextFollowUpOn: "datePast" });
  const [row] = await ctx.tx.insert(followUps).values({ ...input, gymId: ctx.actor.gymId, createdBy: ctx.actor.userId }).returning({ id: followUps.id });
  return row;
}

export async function memberFollowUps(ctx: GymContext, memberId: string) {
  return [...(await ctx.tx.execute<{ id: string; note: string; next_follow_up_on: string | null; created_at: string; by_name: string | null }>(sql`
    select f.id, f.note, f.next_follow_up_on::text as next_follow_up_on, f.created_at, u.name as by_name
    from follow_ups f left join users u on u.id = f.created_by
    where f.gym_id = ${ctx.actor.gymId} and f.member_id = ${memberId} order by f.created_at desc limit 20`))];
}
