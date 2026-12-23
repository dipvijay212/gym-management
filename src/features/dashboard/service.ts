import { sql } from "drizzle-orm";
import { netCollection } from "@/features/payments/service";
import { renewalCounts } from "@/features/renewals/service";
import { monthRange } from "@/lib/dates";
import { can } from "@/lib/permissions";
import type { GymContext } from "@/lib/tenant";

const everything = { q: "", method: null, type: null } as const;

export async function getDashboard(ctx: GymContext) {
  const month = monthRange(ctx.today);
  const counts = await renewalCounts(ctx);
  const [row] = await ctx.tx.execute<{ joined: number; checkins: number }>(sql`
    select (select count(*) from members where gym_id = ${ctx.actor.gymId} and archived_at is null
              and joined_on between ${month.from} and ${month.to})::int as joined,
           (select count(*) from attendance where gym_id = ${ctx.actor.gymId}
              and checked_in_at >= (${ctx.today}::date)::timestamp at time zone 'Asia/Kolkata'
              and checked_in_at < (${ctx.today}::date + 1)::timestamp at time zone 'Asia/Kolkata')::int as checkins`);
  const todayCollection = await netCollection(ctx, { ...everything, from: ctx.today, to: ctx.today });
  let collection: { month: number; chart: { from: string; to: string; amount: number }[] } | null = null;
  if (can(ctx.actor.role, "collection.view")) {
    const first = monthRange(ctx.today, -5).from;
    const sums = [...(await ctx.tx.execute<{ month: string; net: number }>(sql`
      select to_char(paid_on, 'YYYY-MM') as month, sum(case when type = 'payment' then amount_paise else -amount_paise end)::float8 as net
      from payments where gym_id = ${ctx.actor.gymId} and paid_on between ${first} and ${month.to} group by 1`))];
    const chart = [-5, -4, -3, -2, -1, 0].map((offset) => {
      const range = monthRange(ctx.today, offset);
      return { ...range, amount: sums.find((s) => s.month === range.from.slice(0, 7))?.net ?? 0 };
    });
    collection = { month: chart[5].amount, chart };
  }
  return { ...counts, ...row, todayCollection, collection, today: ctx.today, month };
}
