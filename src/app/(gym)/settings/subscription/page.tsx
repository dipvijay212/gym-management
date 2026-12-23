import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/list-parts";
import { Badge } from "@/components/ui/badge";
import { gymSubscriptions } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { readPage } from "@/lib/session";

export default async function SubscriptionPage() {
  const d = await readPage("subscription.view", async (ctx) => {
    const [last] = await ctx.tx.select({ planName: gymSubscriptions.planName }).from(gymSubscriptions)
      .where(and(eq(gymSubscriptions.gymId, ctx.actor.gymId), isNull(gymSubscriptions.voidedAt))).orderBy(desc(gymSubscriptions.endsOn)).limit(1);
    const [count] = await ctx.tx.execute<{ n: number }>(sql`select count(*)::int as n from members where gym_id = ${ctx.actor.gymId} and archived_at is null`);
    return { access: ctx.access, limit: ctx.memberLimit, plan: last?.planName, members: count.n };
  });
  const [t, a] = await Promise.all([getTranslations("subscription"), getTranslations("access")]);
  const rows: [string, string][] = [[t("plan"), d.plan ?? "–"], [t("endsOn"), formatDate(d.access.endsOn)], [t("membersUsed"), String(d.members)], [t("memberLimit"), d.limit === null ? t("noLimit") : String(d.limit)]];
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t("title")}><Badge>{a(d.access.state)}</Badge></PageHeader>
      <dl className="grid gap-3 rounded-xl border bg-card p-4">{rows.map(([k, v]) => <div key={k} className="flex justify-between"><dt className="text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
      <p className="mt-4 text-sm text-muted-foreground">{t("howToRenew")}</p>
    </div>
  );
}
