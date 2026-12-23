import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { plans } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import { audit, type GymContext } from "@/lib/tenant";
import { id, msg, optionalRupees, requiredText, rupees, wholeNumber } from "@/lib/validation";

export const planSchema = z.object({
  name: requiredText(60),
  durationValue: wholeNumber(1, 1000),
  durationUnit: z.enum(["day", "month"], { error: msg("required") }),
  pricePaise: rupees,
  joiningFeePaise: optionalRupees,
});
export const planUpdateSchema = planSchema.extend({ id });
export const planActiveSchema = z.object({ id, isActive: z.boolean() });
export type Plan = typeof plans.$inferSelect;

export async function createPlan(ctx: GymContext, input: z.output<typeof planSchema>) {
  const [row] = await ctx.tx.insert(plans).values({ ...input, gymId: ctx.actor.gymId }).returning();
  await audit(ctx, "planCreated", "plan", row.id, { after: input });
  return { id: row.id };
}

export async function getPlan(ctx: GymContext, planId: string) {
  const [row] = await ctx.tx.select().from(plans).where(and(eq(plans.gymId, ctx.actor.gymId), eq(plans.id, planId)));
  return row ?? null;
}

export async function updatePlan(ctx: GymContext, { id: planId, ...input }: z.output<typeof planUpdateSchema>) {
  const before = await getPlan(ctx, planId);
  if (!before) throw new AppError("notFound");
  await ctx.tx.update(plans).set(input).where(and(eq(plans.gymId, ctx.actor.gymId), eq(plans.id, planId)));
  await audit(ctx, "planUpdated", "plan", planId, { before, after: input });
  return { id: planId };
}

export async function setPlanActive(ctx: GymContext, input: z.output<typeof planActiveSchema>) {
  const [row] = await ctx.tx
    .update(plans).set({ isActive: input.isActive })
    .where(and(eq(plans.gymId, ctx.actor.gymId), eq(plans.id, input.id))).returning({ id: plans.id });
  if (!row) throw new AppError("notFound");
  await audit(ctx, "planUpdated", "plan", input.id, { after: { isActive: input.isActive } });
  return row;
}

export async function listActivePlans(ctx: GymContext) {
  return ctx.tx.select().from(plans).where(and(eq(plans.gymId, ctx.actor.gymId), eq(plans.isActive, true))).orderBy(asc(plans.pricePaise), asc(plans.name));
}

export async function listPlans(ctx: GymContext, f: { q: string; status: "active" | "inactive" | null; page: number }) {
  const rows = await ctx.tx
    .select({
      id: plans.id, name: plans.name, durationValue: plans.durationValue, durationUnit: plans.durationUnit,
      pricePaise: plans.pricePaise, joiningFeePaise: plans.joiningFeePaise, isActive: plans.isActive,
      total: sql<number>`(count(*) over())::int`,
    })
    .from(plans)
    .where(and(
      eq(plans.gymId, ctx.actor.gymId),
      f.q ? sql`${plans.name} ilike ${like(f.q)}` : undefined,
      f.status ? eq(plans.isActive, f.status === "active") : undefined,
    ))
    .orderBy(sql`${plans.isActive} desc`, asc(plans.name))
    .limit(PAGE_SIZE).offset((f.page - 1) * PAGE_SIZE);
  return toPage(rows, f.page);
}
