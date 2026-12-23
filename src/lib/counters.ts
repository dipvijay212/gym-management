import { sql } from "drizzle-orm";
import { gymCounters } from "@/db/schema";
import type { GymContext } from "./tenant";

/**
 * Reserves the next number(s) and returns the last one. The row stays locked until the transaction
 * ends, so two people saving together never get the same number, and a failed save leaves no gap.
 */
export async function nextNumber(ctx: Pick<GymContext, "tx" | "actor">, name: "member_code" | "receipt", period = "", count = 1) {
  const [row] = await ctx.tx
    .insert(gymCounters)
    .values({ gymId: ctx.actor.gymId, name, period, lastValue: count })
    .onConflictDoUpdate({
      target: [gymCounters.gymId, gymCounters.name, gymCounters.period],
      set: { lastValue: sql`${gymCounters.lastValue} + ${count}` },
    })
    .returning({ value: gymCounters.lastValue });
  return row.value;
}

export function memberCode(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(4, "0")}`;
}
export function receiptLabel(period: string | null, no: number | null): string {
  return period && no ? `${period}/${String(no).padStart(4, "0")}` : "–";
}
