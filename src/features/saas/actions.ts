"use server";
import { redirect } from "next/navigation";
import type { z } from "zod";
import type { Result } from "@/lib/errors";
import { getUser, requireSuperAdmin } from "@/lib/session";
import { parseInput, toResultError } from "@/lib/tenant";
import {
  createGym, gymIdSchema, recordGymPayment, recordPaymentSchema, saasPlanSchema, saveSaasPlan, setSuspended, setupSchema, suspendSchema,
  voidGymPayment, voidSaasPaymentSchema,
} from "./service";

async function run<S extends z.ZodType, T>(actorId: string, schema: S, input: unknown, fn: (actorId: string, v: z.output<S>) => Promise<T>): Promise<Result<T>> {
  const parsed = parseInput(schema, input);
  if (!parsed.ok) return parsed;
  try {
    return { ok: true, data: await fn(actorId, parsed.data) };
  } catch (error) {
    return toResultError(error);
  }
}

export async function setupGymAction(input: unknown) {
  const user = await getUser();
  if (!user || user.isSuperAdmin) redirect("/login");
  return run(user.id, setupSchema, input, createGym);
}
export async function saveSaasPlanAction(input: unknown) {
  return run((await requireSuperAdmin()).id, saasPlanSchema, input, saveSaasPlan);
}
export async function recordGymPaymentAction(input: unknown) {
  return run((await requireSuperAdmin()).id, recordPaymentSchema, input, recordGymPayment);
}
export async function voidGymPaymentAction(input: unknown) {
  return run((await requireSuperAdmin()).id, voidSaasPaymentSchema, input, voidGymPayment);
}
export async function suspendGymAction(input: unknown) {
  return run((await requireSuperAdmin()).id, suspendSchema, input, (actor, v) => setSuspended(actor, v.gymId, v.reason));
}
export async function reactivateGymAction(input: unknown) {
  return run((await requireSuperAdmin()).id, gymIdSchema, input, (actor, v) => setSuspended(actor, v.gymId, null));
}
