"use server";
import { getTranslations } from "next-intl/server";
import { createInviteLink } from "@/lib/auth";
import { sendEmail } from "@/lib/email";
import type { Result } from "@/lib/errors";
import { write } from "@/lib/session";
import { AppError } from "@/lib/errors";
import { createStaff, findStaff, newStaffSchema, setStaffActive, staffActiveSchema, staffIdSchema, updateStaff, updateStaffSchema } from "./service";

async function sendInvite(user: { userId: string; name: string; email: string }, gym: string) {
  try {
    const t = await getTranslations("email");
    const link = await createInviteLink(user.userId);
    await sendEmail({ to: user.email, subject: t("inviteSubject", { gym }), text: t("inviteBody", { name: user.name, gym, link }) });
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

export async function createStaffAction(input: unknown): Promise<Result<{ emailed: boolean }>> {
  const result = await write("staff.manage", newStaffSchema, input, async (ctx, v) => ({ ...(await createStaff(ctx, v)), gym: ctx.gym.name }));
  if (!result.ok) return result;
  return { ok: true, data: { emailed: await sendInvite(result.data, result.data.gym) } };
}
export async function resendInviteAction(input: unknown): Promise<Result<null>> {
  const result = await write("staff.manage", staffIdSchema, input, async (ctx, v) => {
    const staff = await findStaff(ctx, v.id);
    if (staff.deactivatedAt) throw new AppError("notFound");
    return { ...staff, gym: ctx.gym.name };
  });
  if (!result.ok) return result;
  return (await sendInvite(result.data, result.data.gym)) ? { ok: true, data: null } : { ok: false, error: "unexpected" };
}
export async function updateStaffAction(input: unknown) {
  return write("staff.manage", updateStaffSchema, input, updateStaff);
}
export async function setStaffActiveAction(input: unknown) {
  return write("staff.manage", staffActiveSchema, input, setStaffActive);
}
