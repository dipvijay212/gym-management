"use server";
import { z } from "zod";
import type { Result } from "@/lib/errors";
import { deleteImage, uploadImage } from "@/lib/images";
import { requireActor, write } from "@/lib/session";
import { toResultError } from "@/lib/tenant";
import { setLogo, settingsSchema, updateSettings } from "./service";

export async function updateSettingsAction(input: unknown) {
  return write("settings.manage", settingsSchema, input, updateSettings);
}

export async function uploadLogoAction(form: FormData): Promise<Result<null>> {
  const file = form.get("photo");
  if (!(file instanceof File)) return { ok: false, error: "checkFields" };
  const allowed = await write("settings.manage", z.object({}), {}, async () => true);
  if (!allowed.ok) return allowed;
  try {
    const { gymId } = await requireActor();
    const logoId = await uploadImage(file, `gyms/${gymId}/logo`);
    const saved = await write("settings.manage", z.object({}), {}, (ctx) => setLogo(ctx, logoId));
    if (!saved.ok) {
      await deleteImage(logoId).catch(console.error);
      return saved;
    }
    if (saved.data.previousLogoId) await deleteImage(saved.data.previousLogoId).catch(console.error);
    return { ok: true, data: null };
  } catch (error) {
    return toResultError(error);
  }
}
