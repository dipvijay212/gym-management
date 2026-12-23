import { getMemberRecord } from "@/features/members/service";
import { fetchImage } from "@/lib/images";
import { readPage } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

export async function GET(_: Request, { params }: RouteContext<"/api/photos/[id]">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) return new Response(null, { status: 404 });
  const photoId = await readPage("members.view", async (ctx) => (await getMemberRecord(ctx, id))?.photoId);
  const image = photoId ? await fetchImage(photoId).catch(() => null) : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300" } });
}
