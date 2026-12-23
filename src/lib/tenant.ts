import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import type { z } from "zod";
import { appDb, type Tx } from "@/db/client";
import { auditLogs, gyms, gymSubscriptions } from "@/db/schema";
import { gymAccess, type Access } from "./access";
import { todayIst } from "./dates";
import { AppError, type ErrorKey, type Result } from "./errors";
import { can, type Permission, type Role } from "./permissions";

/** Who is acting. Always built from the server-side session, never from request data. */
export interface Actor {
  gymId: string;
  userId: string;
  role: Role;
  ip: string | null;
}

export type Gym = typeof gyms.$inferSelect;

export interface GymContext {
  tx: Tx;
  actor: Actor;
  gym: Gym;
  access: Access;
  memberLimit: number | null;
  today: string;
}

/** Opens a transaction locked to one gym. Row Level Security hides every other gym's rows. */
export async function withGym<T>(actor: Actor, fn: (ctx: GymContext) => Promise<T>): Promise<T> {
  return appDb().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.gym_id', ${actor.gymId}, true)`);
    const today = todayIst();
    const [gym] = await tx.select().from(gyms).where(eq(gyms.id, actor.gymId));
    if (!gym) throw new AppError("notFound");
    const valid = and(eq(gymSubscriptions.gymId, actor.gymId), isNull(gymSubscriptions.voidedAt));
    const [last] = await tx.select().from(gymSubscriptions).where(valid).orderBy(desc(gymSubscriptions.endsOn)).limit(1);
    // The limit comes from the subscription running today, not one that starts later.
    const [started] = await tx
      .select({ memberLimit: gymSubscriptions.memberLimit })
      .from(gymSubscriptions)
      .where(and(valid, lte(gymSubscriptions.startsOn, today)))
      .orderBy(desc(gymSubscriptions.startsOn), desc(gymSubscriptions.createdAt))
      .limit(1);
    const access = gymAccess(last ?? null, gym.suspendedAt !== null, today);
    return fn({ tx, actor, gym, access, memberLimit: started?.memberLimit ?? null, today });
  });
}

/** Reads need a permission. Suspended gyms cannot read; expired gyms can. */
export async function gymRead<T>(actor: Actor, permission: Permission, fn: (ctx: GymContext) => Promise<T>): Promise<T> {
  if (!can(actor.role, permission)) throw new AppError("forbidden");
  return withGym(actor, (ctx) => {
    if (ctx.access.state === "suspended") throw new AppError("suspended");
    return fn(ctx);
  });
}

function toFieldErrors(error: z.ZodError): Record<string, ErrorKey> {
  const fields: Record<string, ErrorKey> = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".") || "form";
    fields[path] ??= (/^[a-z][A-Za-z]+$/.test(issue.message) ? issue.message : "invalid") as ErrorKey;
  }
  return fields;
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): Result<z.output<S>> {
  const parsed = schema.safeParse(input);
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, error: "checkFields", fields: toFieldErrors(parsed.error) };
}

const CONSTRAINT_ERRORS: Record<string, { key: ErrorKey; field?: string }> = {
  members_gym_phone: { key: "phoneTaken", field: "phone" },
  memberships_no_overlap: { key: "membershipOverlap", field: "startDate" },
  plans_gym_name: { key: "planNameTaken", field: "name" },
  saas_plans_name_unique: { key: "planNameTaken", field: "name" },
  payments_one_void: { key: "alreadyVoided" },
};

export function toResultError(error: unknown): Result<never> {
  if (error instanceof AppError) return { ok: false, error: error.key, fields: error.fields };
  let e = error as { constraint_name?: string; cause?: unknown } | undefined;
  while (e && !e.constraint_name) e = e.cause as typeof e;
  const known = e?.constraint_name ? CONSTRAINT_ERRORS[e.constraint_name] : undefined;
  if (known) return { ok: false, error: known.key, fields: known.field ? { [known.field]: known.key } : undefined };
  console.error(error);
  return { ok: false, error: "unexpected" };
}

/** The only path for changing gym data: permission, input check, read-only check, one transaction. */
export async function gymWrite<S extends z.ZodType, T>(
  actor: Actor,
  permission: Permission,
  schema: S,
  input: unknown,
  fn: (ctx: GymContext, input: z.output<S>) => Promise<T>,
): Promise<Result<T>> {
  try {
    if (!can(actor.role, permission)) throw new AppError("forbidden");
    const parsed = parseInput(schema, input);
    if (!parsed.ok) return parsed;
    const data = await withGym(actor, async (ctx) => {
      if (ctx.access.state === "suspended") throw new AppError("suspended");
      if (!ctx.access.canWrite) throw new AppError("readOnly");
      const result = await fn(ctx, parsed.data);
      if (Date.now() - ctx.gym.lastActivityAt.getTime() > 5 * 60_000) {
        await ctx.tx.update(gyms).set({ lastActivityAt: new Date() }).where(eq(gyms.id, actor.gymId));
      }
      return result;
    });
    return { ok: true, data };
  } catch (error) {
    return toResultError(error);
  }
}

export type AuditAction = keyof (typeof import("@/messages/en.json"))["auditActions"];

export async function audit(
  ctx: Pick<GymContext, "tx" | "actor">,
  action: AuditAction,
  entity: string,
  entityId: string | null,
  change: { before?: unknown; after?: unknown } = {},
) {
  await ctx.tx.insert(auditLogs).values({
    gymId: ctx.actor.gymId, actorId: ctx.actor.userId, action, entity, entityId,
    before: change.before ?? null, after: change.after ?? null, ip: ctx.actor.ip,
  });
}
