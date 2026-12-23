"use server";
import { write } from "@/lib/session";
import { cancelMembership, cancelSchema, renewSchema, sellMembership } from "./service";

export async function renewMembershipAction(input: unknown) {
  return write("memberships.sell", renewSchema, input, (ctx, { memberId, ...sale }) => sellMembership(ctx, memberId, sale));
}
export async function cancelMembershipAction(input: unknown) {
  return write("memberships.cancel", cancelSchema, input, cancelMembership);
}
