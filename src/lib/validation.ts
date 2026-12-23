import { z } from "zod";
import { isValidDate } from "./dates";
import type { ErrorKey } from "./errors";
import { parseRupees } from "./money";

/** Zod messages are translation keys from messages/en.json "errors". */
export const msg = (key: ErrorKey) => key;

const blankToNull = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : (v ?? null));

export const requiredText = (max: number) =>
  z.string({ error: msg("required") }).trim().min(1, msg("required")).max(max, msg("tooLong"));
export const optionalText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max, msg("tooLong")).nullable());
export const id = z.uuid({ error: msg("required") });

/** Accepts "+91 98765 43210", "098765 43210" or "9876543210" and keeps 10 digits. */
export function normalizePhone(input: string): string {
  const digits = input.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}
const mobileRule = z.string().transform(normalizePhone).refine((v) => /^[6-9]\d{9}$/.test(v), msg("phoneInvalid"));
export const mobile = z.string({ error: msg("required") }).trim().min(1, msg("required")).pipe(mobileRule);
export const optionalMobile = z.preprocess(blankToNull, mobileRule.nullable());
export const contactPhone = z
  .string({ error: msg("required") })
  .trim()
  .min(1, msg("required"))
  .refine((v) => /^\d{10,12}$/.test(v.replace(/[\s+-]/g, "")), msg("phoneInvalid"));

const dateRule = z.string().refine(isValidDate, msg("dateInvalid"));
export const dateString = z.string({ error: msg("required") }).min(1, msg("required")).pipe(dateRule);
export const optionalDate = z.preprocess(blankToNull, dateRule.nullable());

export const rupees = z.string({ error: msg("required") }).trim().min(1, msg("required")).transform((v, ctx) => {
  const paise = parseRupees(v);
  if (paise === null) {
    ctx.addIssue({ code: "custom", message: msg("amountInvalid") });
    return z.NEVER;
  }
  return paise;
});
/** An empty amount means zero. */
export const optionalRupees = z.preprocess((v) => (blankToNull(v) === null ? "0" : v), rupees);
export const email = z.string({ error: msg("required") }).trim().toLowerCase().pipe(z.email(msg("emailInvalid")).max(200, msg("tooLong")));
export const optionalEmail = z.preprocess(blankToNull, z.string().trim().toLowerCase().pipe(z.email(msg("emailInvalid"))).nullable());
export const checkbox = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());
export const wholeNumber = (min: number, max: number) =>
  z.coerce.number({ error: msg("numberInvalid") }).int(msg("numberInvalid")).min(min, msg("numberInvalid")).max(max, msg("numberInvalid"));
export const paymentMethod = z.enum(["cash", "upi", "card", "bank"], { error: msg("required") });
