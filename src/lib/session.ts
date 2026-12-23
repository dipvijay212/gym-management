import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { z } from "zod";
import { adminDb } from "@/db/client";
import { gymUsers } from "@/db/schema";
import { auth } from "./auth";
import { AppError, type Result } from "./errors";
import type { Permission } from "./permissions";
import { can } from "./permissions";
import { gymRead, gymWrite, withGym, type Actor, type GymContext } from "./tenant";

export const getUser = cache(async () => {
  const session = await auth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const { id, name, email, isSuperAdmin } = session.user;
  return { id, name, email, isSuperAdmin: Boolean(isSuperAdmin) };
});

export async function requestIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() ?? null;
}

const getMembership = cache(async (userId: string) => {
  const [row] = await adminDb().select().from(gymUsers).where(eq(gymUsers.userId, userId));
  return row ?? null;
});

/** The signed-in gym user, or a redirect to wherever they need to go first. */
export const requireActor = cache(async (): Promise<Actor> => {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.isSuperAdmin) redirect("/admin");
  const row = await getMembership(user.id);
  if (!row) redirect("/setup");
  if (row.deactivatedAt || row.role === "trainer") redirect("/no-access");
  return { gymId: row.gymId, userId: user.id, role: row.role, ip: await requestIp() };
});

export async function requireSuperAdmin() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (!user.isSuperAdmin) redirect("/dashboard");
  return user;
}

/** Page helper: signed in, allowed, and reading only this gym's data. */
export async function readPage<T>(permission: Permission, fn: (ctx: GymContext) => Promise<T>): Promise<T> {
  const actor = await requireActor();
  if (!can(actor.role, permission)) redirect("/no-access");
  try {
    return await gymRead(actor, permission, fn);
  } catch (error) {
    if (error instanceof AppError && error.key === "suspended") redirect("/suspended");
    throw error;
  }
}

/** Server action helper. */
export async function write<S extends z.ZodType, T>(
  permission: Permission,
  schema: S,
  input: unknown,
  fn: (ctx: GymContext, input: z.output<S>) => Promise<T>,
): Promise<Result<T>> {
  return gymWrite(await requireActor(), permission, schema, input, fn);
}

/** Gym name, access state and role for the page frame. */
export const getShell = cache(async () => {
  const [actor, user] = [await requireActor(), await getUser()];
  return withGym(actor, async ({ gym, access }) => ({ role: actor.role, userName: user!.name, gymName: gym.name, hasLogo: Boolean(gym.logoId), access }));
});
