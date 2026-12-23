import { eq } from "drizzle-orm";
import { z } from "zod";
import { gyms } from "@/db/schema";
import { audit, type GymContext } from "@/lib/tenant";
import { checkbox, contactPhone, msg, requiredText, wholeNumber } from "@/lib/validation";

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const gstin = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() || null : null),
  z.string().regex(GSTIN, msg("gstinInvalid")).nullable(),
);
export const gymDetails = {
  name: requiredText(100),
  address: requiredText(300),
  city: requiredText(60),
  state: requiredText(60),
  pincode: z.string({ error: msg("required") }).trim().regex(/^[1-9]\d{5}$/, msg("pincodeInvalid")),
  phone: contactPhone,
  gstin,
};
export const settingsSchema = z.object({
  ...gymDetails,
  gstEnabled: checkbox,
  gstRatePercent: z.coerce.number({ error: msg("numberInvalid") }).min(0, msg("numberInvalid")).max(28, msg("numberInvalid")),
  memberCodePrefix: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9-]{0,7}$/, msg("prefixInvalid")),
  duplicateCheckinMinutes: wholeNumber(0, 1440),
  staffCanOverride: checkbox,
}).refine((v) => !v.gstEnabled || v.gstin, { path: ["gstin"], message: msg("gstinNeeded") });

export async function updateSettings(ctx: GymContext, { gstRatePercent, ...input }: z.output<typeof settingsSchema>) {
  const next = { ...input, gstRateBp: Math.round(gstRatePercent * 100) };
  const before = Object.fromEntries((Object.keys(next) as (keyof typeof next)[]).map((k) => [k, ctx.gym[k]]));
  await ctx.tx.update(gyms).set(next).where(eq(gyms.id, ctx.actor.gymId));
  await audit(ctx, "settingsUpdated", "gym", ctx.actor.gymId, { before, after: next });
  return { ok: true };
}

export async function setLogo(ctx: GymContext, logoId: string | null) {
  await ctx.tx.update(gyms).set({ logoId }).where(eq(gyms.id, ctx.actor.gymId));
  return { previousLogoId: ctx.gym.logoId };
}
