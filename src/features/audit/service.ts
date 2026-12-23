import { sql } from "drizzle-orm";
import { like, PAGE_SIZE, toPage } from "@/lib/list";
import type { AuditAction, GymContext } from "@/lib/tenant";

export interface AuditRow extends Record<string, unknown> {
  id: string; action: AuditAction; entity: string; entity_id: string | null; before: unknown; after: unknown;
  created_at: string; actor_name: string | null; total: number;
}
export async function listAudit(ctx: GymContext, f: { q: string; entity: string | null; from: string | null; to: string | null; page: number }) {
  return toPage(await ctx.tx.execute<AuditRow>(sql`
    select a.id, a.action, a.entity, a.entity_id, a.before, a.after, a.created_at, u.name as actor_name, (count(*) over())::int as total
    from audit_logs a left join users u on u.id = a.actor_id
    where a.gym_id = ${ctx.actor.gymId}
      ${f.entity ? sql`and a.entity = ${f.entity}` : sql``}
      ${f.q ? sql`and (u.name ilike ${like(f.q)} or a.after::text ilike ${like(f.q)} or a.before::text ilike ${like(f.q)})` : sql``}
      ${f.from ? sql`and a.created_at >= (${f.from}::date)::timestamp at time zone 'Asia/Kolkata'` : sql``}
      ${f.to ? sql`and a.created_at < (${f.to}::date + 1)::timestamp at time zone 'Asia/Kolkata'` : sql``}
    order by a.created_at desc limit ${PAGE_SIZE} offset ${(f.page - 1) * PAGE_SIZE}`), f.page);
}
