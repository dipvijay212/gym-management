import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { members, memberships } from "@/db/schema";
import { getPlan } from "@/features/plans/service";
import { insertPayment } from "@/features/payments/service";
import { membershipEndDate, renewalStartDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { gstInside } from "@/lib/money";
import { audit, type GymContext } from "@/lib/tenant";
import { dateString, id, optionalDate, optionalRupees, optionalText, paymentMethod, requiredText } from "@/lib/validation";

export const saleSchema = z.object({
  planId: id,
  startDate: dateString,
  joiningFeePaise: optionalRupees,
  discountPaise: optionalRupees,
  paidPaise: optionalRupees,
  method: paymentMethod,
  referenceNo: optionalText(60),
  dueDate: optionalDate,
  idempotencyKey: id,
});
export type SaleInput = z.output<typeof saleSchema>;
export const renewSchema = saleSchema.extend({ memberId: id });
export const cancelSchema = z.object({ membershipId: id, reason: requiredText(300) });
export const DEFAULT_DUE_DAYS = 7;

/** Saves a membership and its first payment together: both are stored, or neither. */
export async function sellMembership(ctx: GymContext, memberId: string, input: SaleInput) {
  const [member] = await ctx.tx.select({ id: members.id, archivedAt: members.archivedAt }).from(members)
    .where(and(eq(members.gymId, ctx.actor.gymId), eq(members.id, memberId))).for("update");
  if (!member) throw new AppError("notFound");
  if (member.archivedAt) throw new AppError("memberArchived");
  const plan = await getPlan(ctx, input.planId);
  if (!plan) throw new AppError("notFound");
  if (!plan.isActive) throw new AppError("planInactive", { planId: "planInactive" });

  const gross = plan.pricePaise + input.joiningFeePaise;
  if (input.discountPaise > gross) throw new AppError("discountTooMuch", { discountPaise: "discountTooMuch" });
  const totalPaise = gross - input.discountPaise;
  if (input.paidPaise > totalPaise) throw new AppError("overpayment", { paidPaise: "overpayment" });
  const hasBalance = input.paidPaise < totalPaise;
  if (hasBalance && !input.dueDate) throw new AppError("dueDateNeeded", { dueDate: "dueDateNeeded" });
  if (hasBalance && input.dueDate! < ctx.today) throw new AppError("dueDatePast", { dueDate: "dueDatePast" });

  const [previous] = await ctx.tx.select({ id: memberships.id }).from(memberships)
    .where(and(eq(memberships.gymId, ctx.actor.gymId), eq(memberships.memberId, memberId), isNull(memberships.cancelledAt)))
    .orderBy(sql`${memberships.endDate} desc`).limit(1);
  const gstRateBp = ctx.gym.gstEnabled ? ctx.gym.gstRateBp : 0;
  const values = {
    planName: plan.name, durationValue: plan.durationValue, durationUnit: plan.durationUnit, pricePaise: plan.pricePaise,
    joiningFeePaise: input.joiningFeePaise, discountPaise: input.discountPaise, totalPaise,
    startDate: input.startDate, endDate: membershipEndDate(input.startDate, plan.durationValue, plan.durationUnit),
  };
  const [row] = await ctx.tx.insert(memberships).values({
    ...values, gymId: ctx.actor.gymId, memberId, planId: plan.id, gstRateBp, gstPaise: gstInside(totalPaise, gstRateBp),
    dueDate: hasBalance ? input.dueDate : null, renewedFromId: previous?.id ?? null, createdBy: ctx.actor.userId,
  }).returning({ id: memberships.id });
  await audit(ctx, previous ? "membershipRenewed" : "membershipSold", "membership", row.id, { after: values });
  const paymentId = input.paidPaise > 0
    ? await insertPayment(ctx, { id: row.id, memberId }, { ...input, amountPaise: input.paidPaise })
    : null;
  return { memberId, membershipId: row.id, paymentId };
}

export async function cancelMembership(ctx: GymContext, input: z.output<typeof cancelSchema>) {
  const [row] = await ctx.tx.update(memberships)
    .set({ cancelledAt: new Date(), cancelledBy: ctx.actor.userId, cancelReason: input.reason })
    .where(and(eq(memberships.gymId, ctx.actor.gymId), eq(memberships.id, input.membershipId), isNull(memberships.cancelledAt)))
    .returning({ id: memberships.id, memberId: memberships.memberId });
  if (!row) throw new AppError("membershipCancelled");
  await audit(ctx, "membershipCancelled", "membership", row.id, { after: { reason: input.reason } });
  return row;
}

/** Suggested start date for the next membership. */
export async function nextStartDate(ctx: GymContext, memberId: string) {
  const [row] = await ctx.tx.execute<{ last_end: string | null }>(sql`
    select max(end_date)::text as last_end from memberships
    where gym_id = ${ctx.actor.gymId} and member_id = ${memberId} and cancelled_at is null`);
  return renewalStartDate(row.last_end, ctx.today);
}

export type MembershipStatus = "upcoming" | "active" | "expiring" | "expired" | "cancelled";
export interface MembershipRow extends Record<string, unknown> {
  id: string; plan_name: string; start_date: string; end_date: string; status: MembershipStatus; total: number; paid: number;
  due: number; due_date: string | null; source: "sale" | "import"; cancel_reason: string | null;
}
export async function memberMemberships(ctx: GymContext, memberId: string) {
  return [...(await ctx.tx.execute<MembershipRow>(sql`
    select ms.id, ms.plan_name, ms.start_date::text as start_date, ms.end_date::text as end_date,
      membership_status(ms.start_date, ms.end_date, ms.cancelled_at, ${ctx.today}::date) as status,
      b.total_paise::float8 as total, b.paid_paise::float8 as paid, b.due_paise::float8 as due, ms.due_date::text as due_date,
      ms.source, ms.cancel_reason
    from memberships ms join membership_balances b on b.id = ms.id
    where ms.gym_id = ${ctx.actor.gymId} and ms.member_id = ${memberId}
    order by ms.start_date desc, ms.created_at desc`))];
}
