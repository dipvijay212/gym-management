"use server";
import { deleteImage, uploadImage } from "@/lib/images";
import { requireActor, write } from "@/lib/session";
import { toResultError } from "@/lib/tenant";
import type { Result } from "@/lib/errors";
import { id } from "@/lib/validation";
import { z } from "zod";
import { createMember, getMemberRecord, memberIdSchema, newMemberSchema, setArchived, setMemberPhoto, updateMember, updateMemberSchema } from "./service";

export async function createMemberAction(input: unknown) {
  return write("members.edit", newMemberSchema, input, createMember);
}
export async function updateMemberAction(input: unknown) {
  return write("members.edit", updateMemberSchema, input, updateMember);
}
export async function archiveMemberAction(input: unknown) {
  return write("members.archive", memberIdSchema, input, (ctx, v) => setArchived(ctx, v.id, true));
}
export async function restoreMemberAction(input: unknown) {
  return write("members.archive", memberIdSchema, input, (ctx, v) => setArchived(ctx, v.id, false));
}

export async function uploadMemberPhotoAction(form: FormData): Promise<Result<null>> {
  const parsed = id.safeParse(form.get("memberId"));
  const file = form.get("photo");
  if (!parsed.success || !(file instanceof File)) return { ok: false, error: "checkFields" };
  const memberId = parsed.data;
  // The write check runs first (permission, subscription, ownership), so nothing is uploaded for a blocked user.
  const allowed = await write("members.edit", z.object({}), {}, async (ctx) => Boolean(await getMemberRecord(ctx, memberId)));
  if (!allowed.ok) return allowed;
  if (!allowed.data) return { ok: false, error: "notFound" };
  try {
    const { gymId } = await requireActor();
    const photoId = await uploadImage(file, `gyms/${gymId}/members`);
    const saved = await write("members.edit", z.object({}), {}, (ctx) => setMemberPhoto(ctx, memberId, photoId));
    if (!saved.ok) {
      await deleteImage(photoId).catch(console.error);
      return saved;
    }
    if (saved.data.previousPhotoId) await deleteImage(saved.data.previousPhotoId).catch(console.error);
    return { ok: true, data: null };
  } catch (error) {
    return toResultError(error);
  }
}
