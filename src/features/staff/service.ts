import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { adminDb } from "@/db/client";
import { gymUsers, sessions, users } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import { audit, type GymContext } from "@/lib/tenant";
import { email, id, optionalMobile, requiredText } from "@/lib/validation";

export const newStaffSchema = z.object({ name: requiredText(100), email, phone: optionalMobile });
export const updateStaffSchema = z.object({ id, name: requiredText(100), phone: optionalMobile });
export const staffActiveSchema = z.object({ id, isActive: z.boolean() });
export const staffIdSchema = z.object({ id });

// Logins live outside gym data, so these use the admin connection and filter by the session's gym_id themselves.
const mine = (ctx: GymContext, gymUserId: string) =>
  and(eq(gymUsers.gymId, ctx.actor.gymId), eq(gymUsers.id, gymUserId), eq(gymUsers.role, "staff"));

export async function createStaff(ctx: GymContext, input: z.output<typeof newStaffSchema>) {
  return adminDb().transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ name: input.name, email: input.email }).onConflictDoNothing().returning({ id: users.id });
    if (!user) throw new AppError("emailTaken", { email: "emailTaken" });
    const [row] = await tx.insert(gymUsers).values({ gymId: ctx.actor.gymId, userId: user.id, role: "staff", phone: input.phone }).returning({ id: gymUsers.id });
    await audit({ tx, actor: ctx.actor }, "staffAdded", "staff", row.id, { after: { name: input.name, email: input.email, role: "staff" } });
    return { id: row.id, userId: user.id, email: input.email, name: input.name };
  });
}

export async function findStaff(ctx: GymContext, gymUserId: string) {
  const [row] = await adminDb().select({ id: gymUsers.id, userId: users.id, name: users.name, email: users.email, phone: gymUsers.phone, deactivatedAt: gymUsers.deactivatedAt })
    .from(gymUsers).innerJoin(users, eq(users.id, gymUsers.userId)).where(mine(ctx, gymUserId));
  if (!row) throw new AppError("notFound");
  return row;
}

export async function updateStaff(ctx: GymContext, input: z.output<typeof updateStaffSchema>) {
  const before = await findStaff(ctx, input.id);
  return adminDb().transaction(async (tx) => {
    await tx.update(users).set({ name: input.name, updatedAt: new Date() }).where(eq(users.id, before.userId));
    await tx.update(gymUsers).set({ phone: input.phone }).where(mine(ctx, input.id));
    await audit({ tx, actor: ctx.actor }, "staffUpdated", "staff", input.id, {
      before: { name: before.name, phone: before.phone }, after: { name: input.name, phone: input.phone },
    });
    return { id: input.id };
  });
}

/** Deactivating also signs the person out everywhere. */
export async function setStaffActive(ctx: GymContext, input: z.output<typeof staffActiveSchema>) {
  const staff = await findStaff(ctx, input.id);
  return adminDb().transaction(async (tx) => {
    await tx.update(gymUsers).set({ deactivatedAt: input.isActive ? null : new Date() }).where(mine(ctx, input.id));
    if (!input.isActive) await tx.delete(sessions).where(eq(sessions.userId, staff.userId));
    await audit({ tx, actor: ctx.actor }, input.isActive ? "staffReactivated" : "staffDeactivated", "staff", input.id, { after: { name: staff.name } });
    return { id: input.id };
  });
}

export interface StaffRow extends Record<string, unknown> {
  id: string; name: string; email: string; phone: string | null; role: "owner" | "staff"; active: boolean; total: number;
}
export async function listStaff(ctx: GymContext, f: { q: string; status: "active" | "inactive" | null; page: number }) {
  return toPage(await ctx.tx.execute<StaffRow>(sql`
    select g.id, u.name, u.email, g.phone, g.role, g.deactivated_at is null as active, (count(*) over())::int as total
    from gym_users g join users u on u.id = g.user_id
    where g.gym_id = ${ctx.actor.gymId}
      ${f.q ? sql`and (u.name ilike ${like(f.q)} or u.email ilike ${like(f.q)})` : sql``}
      ${f.status ? sql`and (g.deactivated_at is null) = ${f.status === "active"}` : sql``}
    order by g.role, lower(u.name) limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}
