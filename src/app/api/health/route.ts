import { sql } from "drizzle-orm";
import { appDb } from "@/db/client";

export async function GET() {
  try {
    await appDb().execute(sql`select 1`);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}
