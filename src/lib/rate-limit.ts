import { sql } from "drizzle-orm";
import { adminDb } from "@/db/client";

/** Counts a hit and says whether it is still allowed. Safe with many servers: the count lives in Postgres. */
export async function allowHit(key: string, max: number, windowSeconds: number): Promise<boolean> {
  const rows = await adminDb().execute<{ count: number }>(sql`
    insert into rate_limits as r (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when r.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else r.count + 1 end,
      window_start = case when r.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else r.window_start end
    returning count`);
  // Old counters are useless after a day; clear them now and then.
  if (Math.random() < 0.01) await adminDb().execute(sql`delete from rate_limits where window_start < now() - interval '1 day'`);
  return rows[0].count <= max;
}
