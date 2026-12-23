import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { members, memberships, plans } from "@/db/schema";
import { checkMemberLimit, memberSchema, newQrToken } from "@/features/members/service";
import { memberCode, nextNumber } from "@/lib/counters";
import { addDays, daysBetween, membershipEndDate } from "@/lib/dates";
import type { ErrorKey } from "@/lib/errors";
import { parseRupees } from "@/lib/money";
import { audit, type GymContext } from "@/lib/tenant";
import { IMPORT_FIELDS, parseImportDate, type ImportField, type Mapping } from "./fields";
import { MAX_IMPORT_ROWS } from "./parse";

const column = z.number().int().min(0).max(49);
export const importSchema = z.object({
  rows: z.array(z.array(z.string().max(1000)).max(50)).min(1).max(MAX_IMPORT_ROWS),
  mapping: z.partialRecord(z.enum(IMPORT_FIELDS), column).refine((m) => m.name !== undefined && m.phone !== undefined, "mapNamePhone"),
});

export interface RowProblem { field: ImportField; error: ErrorKey }
export interface CheckedRow { row: number; name: string; phone: string; planName: string; endDate: string; problems: RowProblem[] }
type Ready = { member: z.output<typeof memberSchema>; membership: Omit<typeof memberships.$inferInsert, "gymId" | "memberId"> | null };

function parseGender(v: string) {
  const s = v.trim().toLowerCase();
  if (!s) return null;
  if (["m", "male", "man"].includes(s)) return "male";
  if (["f", "female", "woman"].includes(s)) return "female";
  return ["o", "other", "others"].includes(s) ? "other" : "invalid";
}

/** Finds the start date whose membership ends on the given day. */
function startFor(end: string, value: number, unit: "day" | "month") {
  if (unit === "day") return addDays(end, 1 - value);
  let start = addDays(end, -31 * value - 3);
  while (membershipEndDate(start, value, unit) < end && daysBetween(start, end) > 0) start = addDays(start, 1);
  return start;
}

async function check(ctx: GymContext, rows: string[][], mapping: Mapping) {
  const gymPlans = await ctx.tx.select().from(plans).where(eq(plans.gymId, ctx.actor.gymId));
  const planByName = new Map(gymPlans.map((p) => [p.name.toLowerCase(), p]));
  const taken = new Set((await ctx.tx.select({ phone: members.phone }).from(members).where(eq(members.gymId, ctx.actor.gymId))).map((r) => r.phone));
  const seen = new Set<string>();
  const checked: CheckedRow[] = [];
  const ready: Ready[] = [];

  rows.forEach((cells, index) => {
    const get = (f: ImportField) => (mapping[f] === undefined ? "" : (cells[mapping[f]] ?? "").trim());
    const problems: RowProblem[] = [];
    const date = (f: ImportField, fallback: string | null) => {
      const raw = get(f);
      if (!raw) return fallback;
      return parseImportDate(raw) ?? "invalid";
    };
    const parsed = memberSchema.safeParse({
      name: get("name"), phone: get("phone"), email: get("email"), gender: parseGender(get("gender")),
      dateOfBirth: date("dateOfBirth", null), address: get("address"), emergencyName: get("emergencyName"),
      emergencyPhone: get("emergencyPhone"), joinedOn: date("joinedOn", date("startDate", ctx.today)), notes: get("notes"),
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] as ImportField;
        if (!problems.some((p) => p.field === field)) problems.push({ field, error: issue.message as ErrorKey });
      }
    } else {
      const { phone } = parsed.data;
      if (taken.has(phone)) problems.push({ field: "phone", error: "phoneTaken" });
      else if (seen.has(phone)) problems.push({ field: "phone", error: "phoneTwice" });
      seen.add(phone);
    }

    let membership: Ready["membership"] = null;
    const planName = get("planName");
    if (planName || get("endDate") || get("startDate") || get("duePaise")) {
      const plan = planByName.get(planName.toLowerCase());
      const rawEnd = date("endDate", null);
      const rawStart = date("startDate", null);
      const validDate = (v: string | null) => v === null || requiredDate.safeParse(v).success;
      const due = get("duePaise") ? parseRupees(get("duePaise")) : 0;
      if (!plan) problems.push({ field: "planName", error: planName ? "planUnknown" : "required" });
      if (!validDate(rawEnd)) problems.push({ field: "endDate", error: "dateInvalid" });
      if (!validDate(rawStart)) problems.push({ field: "startDate", error: "dateInvalid" });
      if (!rawEnd && !rawStart) problems.push({ field: "endDate", error: "required" });
      if (due === null) problems.push({ field: "duePaise", error: "amountInvalid" });
      if (plan && due !== null && validDate(rawEnd) && validDate(rawStart) && (rawEnd || rawStart)) {
        const startDate = rawStart ?? startFor(rawEnd!, plan.durationValue, plan.durationUnit);
        const endDate = rawEnd ?? membershipEndDate(startDate, plan.durationValue, plan.durationUnit);
        if (endDate < startDate) problems.push({ field: "endDate", error: "endBeforeStart" });
        if (due > plan.pricePaise) problems.push({ field: "duePaise", error: "dueTooMuch" });
        membership = {
          planId: plan.id, planName: plan.name, durationValue: plan.durationValue, durationUnit: plan.durationUnit,
          pricePaise: plan.pricePaise, totalPaise: plan.pricePaise, openingPaidPaise: plan.pricePaise - due,
          startDate, endDate, dueDate: due > 0 ? ctx.today : null, source: "import", createdBy: ctx.actor.userId,
        };
      }
    }
    // Row 1 in the file is the heading.
    checked.push({ row: index + 2, name: get("name"), phone: get("phone"), planName, endDate: get("endDate"), problems });
    if (problems.length === 0 && parsed.success) ready.push({ member: parsed.data, membership });
  });
  return { checked, ready };
}
const requiredDate = memberSchema.shape.joinedOn;

export async function previewImport(ctx: GymContext, input: z.output<typeof importSchema>) {
  const { checked, ready } = await check(ctx, input.rows, input.mapping);
  return { rows: checked, valid: ready.length };
}

/** Checks everything again, then saves all good rows together. Rows with problems are skipped and reported. */
export async function runImport(ctx: GymContext, input: z.output<typeof importSchema>) {
  const { checked, ready } = await check(ctx, input.rows, input.mapping);
  if (ready.length > 0) {
    await checkMemberLimit(ctx, ready.length);
    const last = await nextNumber(ctx, "member_code", "", ready.length);
    const base = { gymId: ctx.actor.gymId, createdBy: ctx.actor.userId };
    const rows = ready.map((r, i) => ({
      id: randomUUID(), membership: r.membership,
      member: { ...r.member, ...base, code: memberCode(ctx.gym.memberCodePrefix, last - ready.length + 1 + i), qrToken: newQrToken() },
    }));
    for (let i = 0; i < rows.length; i += 200) {
      const chunk = rows.slice(i, i + 200);
      await ctx.tx.insert(members).values(chunk.map((r) => ({ id: r.id, ...r.member })));
      const sales = chunk.flatMap((r) => (r.membership ? [{ ...r.membership, gymId: ctx.actor.gymId, memberId: r.id }] : []));
      if (sales.length) await ctx.tx.insert(memberships).values(sales);
    }
    await audit(ctx, "membersImported", "member", null, { after: { imported: ready.length, skipped: checked.length - ready.length } });
  }
  return { imported: ready.length, failed: checked.filter((r) => r.problems.length > 0) };
}
