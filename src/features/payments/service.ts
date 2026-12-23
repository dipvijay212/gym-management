import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { memberships, payments } from "@/db/schema";
import { nextNumber } from "@/lib/counters";
import { financialYear } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import { audit, type GymContext } from "@/lib/tenant";
import { id, optionalDate, optionalText, paymentMethod, requiredText, rupees } from "@/lib/validation";

export type PaymentMethod = z.output<typeof paymentMethod>;

export const collectSchema = z.object({
  membershipId: id,
  amountPaise: rupees,
  method: paymentMethod,
  referenceNo: optionalText(60),
  dueDate: optionalDate,
  idempotencyKey: id,
});
export const voidSchema = z.object({ paymentId: id, reason: requiredText(300) });
export const refundSchema = z.object({
  paymentId: id, amountPaise: rupees, method: paymentMethod, referenceNo: optionalText(60),
  reason: requiredText(300), idempotencyKey: id,
});

/** Locks the membership so two payments saved together cannot both pass the balance check. */
async function lockMembership(ctx: GymContext, membershipId: string) {
  const [row] = await ctx.tx.select().from(memberships)
    .where(and(eq(memberships.gymId, ctx.actor.gymId), eq(memberships.id, membershipId))).for("update");
  if (!row) throw new AppError("notFound");
  return row;
}

async function duePaise(ctx: GymContext, membershipId: string) {
  const [row] = await ctx.tx.execute<{ due: number }>(
    sql`select due_paise::float8 as due from membership_balances where gym_id = ${ctx.actor.gymId} and id = ${membershipId}`);
  return row.due;
}

/** Adds a payment with the next receipt number. The caller has already locked the membership. */
export async function insertPayment(
  ctx: GymContext,
  membership: { id: string; memberId: string },
  p: { amountPaise: number; method: PaymentMethod; referenceNo: string | null; idempotencyKey: string },
) {
  if (p.amountPaise <= 0) throw new AppError("amountInvalid", { amountPaise: "amountInvalid" });
  if (p.amountPaise > (await duePaise(ctx, membership.id))) throw new AppError("overpayment", { amountPaise: "overpayment" });
  const period = financialYear(ctx.today);
  const receiptNo = await nextNumber(ctx, "receipt", period);
  const [row] = await ctx.tx.insert(payments).values({
    gymId: ctx.actor.gymId, memberId: membership.memberId, membershipId: membership.id, type: "payment",
    amountPaise: p.amountPaise, method: p.method, referenceNo: p.referenceNo, paidOn: ctx.today,
    receiptPeriod: period, receiptNo, idempotencyKey: p.idempotencyKey, collectedBy: ctx.actor.userId,
  }).returning({ id: payments.id });
  await audit(ctx, "paymentCollected", "payment", row.id, { after: { amountPaise: p.amountPaise, method: p.method, receiptPeriod: period, receiptNo } });
  return row.id;
}

async function findByKey(ctx: GymContext, key: string) {
  const [row] = await ctx.tx.select({ id: payments.id, memberId: payments.memberId }).from(payments)
    .where(and(eq(payments.gymId, ctx.actor.gymId), eq(payments.idempotencyKey, key)));
  return row ?? null;
}

export async function collectPayment(ctx: GymContext, input: z.output<typeof collectSchema>) {
  const membership = await lockMembership(ctx, input.membershipId);
  // A double tap sends the same key twice: return the first payment instead of adding another.
  const existing = await findByKey(ctx, input.idempotencyKey);
  if (existing) return { paymentId: existing.id };
  if (membership.cancelledAt) throw new AppError("membershipCancelled");
  const paymentId = await insertPayment(ctx, membership, input);
  if (input.dueDate && (await duePaise(ctx, membership.id)) > 0) {
    if (input.dueDate < ctx.today) throw new AppError("dueDatePast", { dueDate: "dueDatePast" });
    await ctx.tx.update(memberships).set({ dueDate: input.dueDate })
      .where(and(eq(memberships.gymId, ctx.actor.gymId), eq(memberships.id, membership.id)));
  }
  return { paymentId };
}

async function lockOriginal(ctx: GymContext, paymentId: string) {
  const [found] = await ctx.tx.select().from(payments).where(and(eq(payments.gymId, ctx.actor.gymId), eq(payments.id, paymentId)));
  if (!found || found.type !== "payment") throw new AppError("notFound");
  await lockMembership(ctx, found.membershipId);
  const reversals = await ctx.tx.select().from(payments)
    .where(and(eq(payments.gymId, ctx.actor.gymId), eq(payments.reversesPaymentId, paymentId)));
  return {
    payment: found,
    voided: reversals.some((r) => r.type === "void"),
    refundedPaise: reversals.filter((r) => r.type === "refund").reduce((sum, r) => sum + r.amountPaise, 0),
  };
}

/** For a payment entered by mistake. The due comes back. Dated like the original, so that day's total is corrected. */
export async function voidPayment(ctx: GymContext, input: z.output<typeof voidSchema>) {
  const { payment, voided, refundedPaise } = await lockOriginal(ctx, input.paymentId);
  if (voided) throw new AppError("alreadyVoided");
  if (refundedPaise > 0) throw new AppError("voidAfterRefund");
  const [row] = await ctx.tx.insert(payments).values({
    gymId: ctx.actor.gymId, memberId: payment.memberId, membershipId: payment.membershipId, type: "void",
    reversesPaymentId: payment.id, amountPaise: payment.amountPaise, method: payment.method, paidOn: payment.paidOn,
    reason: input.reason, collectedBy: ctx.actor.userId,
  }).returning({ id: payments.id });
  await audit(ctx, "paymentVoided", "payment", payment.id, { after: { amountPaise: payment.amountPaise, reason: input.reason } });
  return row;
}

/** Money given back to the member. It lowers today's collection but does not reopen the due. */
export async function refundPayment(ctx: GymContext, input: z.output<typeof refundSchema>) {
  const { payment, voided, refundedPaise } = await lockOriginal(ctx, input.paymentId);
  const existing = await findByKey(ctx, input.idempotencyKey);
  if (existing) return { id: existing.id };
  if (voided) throw new AppError("alreadyVoided");
  if (input.amountPaise <= 0) throw new AppError("amountInvalid", { amountPaise: "amountInvalid" });
  if (refundedPaise + input.amountPaise > payment.amountPaise) throw new AppError("refundTooMuch", { amountPaise: "refundTooMuch" });
  const [row] = await ctx.tx.insert(payments).values({
    gymId: ctx.actor.gymId, memberId: payment.memberId, membershipId: payment.membershipId, type: "refund",
    reversesPaymentId: payment.id, amountPaise: input.amountPaise, method: input.method, referenceNo: input.referenceNo,
    paidOn: ctx.today, reason: input.reason, idempotencyKey: input.idempotencyKey, collectedBy: ctx.actor.userId,
  }).returning({ id: payments.id });
  await audit(ctx, "paymentRefunded", "payment", payment.id, { after: { amountPaise: input.amountPaise, reason: input.reason } });
  return row;
}

export const PAYMENT_TYPES = ["payment", "void", "refund"] as const;
export const PAYMENT_METHODS = ["cash", "upi", "card", "bank"] as const;
export interface PaymentFilter {
  q: string; method: PaymentMethod | null; type: (typeof PAYMENT_TYPES)[number] | null;
  from: string | null; to: string | null; page: number;
}

const paymentWhere = (ctx: GymContext, f: Omit<PaymentFilter, "page">) => sql`
  p.gym_id = ${ctx.actor.gymId}
  ${f.q ? sql`and (m.name ilike ${like(f.q)} or m.phone like ${like(f.q)} or m.code ilike ${like(f.q)} or p.reference_no ilike ${like(f.q)}
    or p.receipt_period || '/' || lpad(p.receipt_no::text, greatest(4, length(p.receipt_no::text)), '0') ilike ${like(f.q)})` : sql``}
  ${f.method ? sql`and p.method = ${f.method}` : sql``}
  ${f.type ? sql`and p.type = ${f.type}` : sql``}
  ${f.from ? sql`and p.paid_on >= ${f.from}` : sql``}
  ${f.to ? sql`and p.paid_on <= ${f.to}` : sql``}`;

export interface PaymentRow extends Record<string, unknown> {
  id: string; member_id: string; member_name: string; member_code: string; type: "payment" | "void" | "refund";
  amount: number; method: PaymentMethod; paid_on: string; receipt_period: string | null; receipt_no: number | null;
  original_id: string; is_voided: boolean; total: number;
}

export async function listPayments(ctx: GymContext, f: PaymentFilter) {
  return toPage(await ctx.tx.execute<PaymentRow>(sql`
    select p.id, p.member_id, m.name as member_name, m.code as member_code, p.type, p.amount_paise::float8 as amount, p.method,
      p.paid_on::text as paid_on, coalesce(p.receipt_period, o.receipt_period) as receipt_period, coalesce(p.receipt_no, o.receipt_no) as receipt_no,
      coalesce(p.reverses_payment_id, p.id) as original_id,
      exists (select 1 from payments v where v.gym_id = p.gym_id and v.reverses_payment_id = p.id and v.type = 'void') as is_voided,
      (count(*) over())::int as total
    from payments p
    join members m on m.gym_id = p.gym_id and m.id = p.member_id
    left join payments o on o.gym_id = p.gym_id and o.id = p.reverses_payment_id
    where ${paymentWhere(ctx, f)}
    order by p.paid_on desc, p.created_at desc limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}

/** Money received minus voids and refunds. The dashboard and the payments list both use this. */
export async function netCollection(ctx: GymContext, f: Omit<PaymentFilter, "page">): Promise<number> {
  const [row] = await ctx.tx.execute<{ net: number }>(sql`
    select coalesce(sum(case when p.type = 'payment' then p.amount_paise else -p.amount_paise end), 0)::float8 as net
    from payments p join members m on m.gym_id = p.gym_id and m.id = p.member_id where ${paymentWhere(ctx, f)}`);
  return row.net;
}

export interface PaymentDetail extends Record<string, unknown> {
  id: string; member_id: string; membership_id: string; member_name: string; member_code: string; member_phone: string;
  amount: number; method: PaymentMethod; reference_no: string | null; paid_on: string; receipt_period: string; receipt_no: number;
  collected_by: string; plan_name: string; start_date: string; end_date: string; price: number; joining_fee: number; discount: number;
  membership_total: number; gst_rate_bp: number; opening_paid: number; balance_after: number; voided: boolean; refunded: number;
}

export async function getPayment(ctx: GymContext, paymentId: string): Promise<PaymentDetail | null> {
  const [row] = await ctx.tx.execute<PaymentDetail>(sql`
    select p.id, p.member_id, p.membership_id, m.name as member_name, m.code as member_code, m.phone as member_phone,
      p.amount_paise::float8 as amount, p.method, p.reference_no, p.paid_on::text as paid_on, p.receipt_period, p.receipt_no,
      u.name as collected_by, ms.plan_name, ms.start_date::text as start_date, ms.end_date::text as end_date,
      ms.price_paise::float8 as price, ms.joining_fee_paise::float8 as joining_fee, ms.discount_paise::float8 as discount,
      ms.total_paise::float8 as membership_total, ms.gst_rate_bp, ms.opening_paid_paise::float8 as opening_paid,
      (ms.total_paise - ms.opening_paid_paise - coalesce((
        select sum(e.amount_paise) from payments e
        where e.gym_id = p.gym_id and e.membership_id = p.membership_id and e.type = 'payment'
          and (e.created_at, e.receipt_period, e.receipt_no) <= (p.created_at, p.receipt_period, p.receipt_no)
          and not exists (select 1 from payments v where v.gym_id = e.gym_id and v.reverses_payment_id = e.id and v.type = 'void' and v.created_at < p.created_at)
      ), 0))::float8 as balance_after,
      exists (select 1 from payments v where v.gym_id = p.gym_id and v.reverses_payment_id = p.id and v.type = 'void') as voided,
      coalesce((select sum(r.amount_paise) from payments r where r.gym_id = p.gym_id and r.reverses_payment_id = p.id and r.type = 'refund'), 0)::float8 as refunded
    from payments p
    join members m on m.gym_id = p.gym_id and m.id = p.member_id
    join memberships ms on ms.gym_id = p.gym_id and ms.id = p.membership_id
    left join users u on u.id = p.collected_by
    where p.gym_id = ${ctx.actor.gymId} and p.id = ${paymentId} and p.type = 'payment'`);
  return row ?? null;
}

export async function listReversals(ctx: GymContext, paymentId: string) {
  return [...(await ctx.tx.execute<{ id: string; type: "void" | "refund"; amount: number; method: PaymentMethod; reason: string; created_at: string; by_name: string }>(sql`
    select p.id, p.type, p.amount_paise::float8 as amount, p.method, p.reason, p.created_at, u.name as by_name
    from payments p left join users u on u.id = p.collected_by
    where p.gym_id = ${ctx.actor.gymId} and p.reverses_payment_id = ${paymentId} order by p.created_at`))];
}
