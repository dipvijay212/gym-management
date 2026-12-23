import { fetchImage } from "@/lib/images";
import { readPage } from "@/lib/session";

export async function GET() {
  const logoId = await readPage("dashboard.view", async (ctx) => ctx.gym.logoId);
  const image = logoId ? await fetchImage(logoId).catch(() => null) : null;
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image), { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300" } });
}
