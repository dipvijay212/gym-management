"use server";
import { write } from "@/lib/session";
import { createPlan, planActiveSchema, planSchema, planUpdateSchema, setPlanActive, updatePlan } from "./service";

export async function createPlanAction(input: unknown) {
  return write("plans.manage", planSchema, input, createPlan);
}
export async function updatePlanAction(input: unknown) {
  return write("plans.manage", planUpdateSchema, input, updatePlan);
}
export async function setPlanActiveAction(input: unknown) {
  return write("plans.manage", planActiveSchema, input, setPlanActive);
}
