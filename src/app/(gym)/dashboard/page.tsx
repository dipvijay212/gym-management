import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { PageHeader } from "@/components/shared/list-parts";
import { Button } from "@/components/ui/button";
import { CollectionChart } from "@/features/dashboard/chart";
import { getDashboard } from "@/features/dashboard/service";
import { formatMoney } from "@/lib/money";
import { readPage } from "@/lib/session";

export async function generateMetadata() {
  return { title: (await getTranslations("dashboard"))("title") };
}

export default async function DashboardPage() {
  const t = await getTranslations("dashboard");
  const m = await getTranslations("members");
  const d = await readPage("dashboard.view", getDashboard);
  const tiles = [
    { label: t("active"), value: d.current, href: "/members?status=current" },
    { label: t("checkins"), value: d.checkins, href: `/attendance?from=${d.today}&to=${d.today}` },
    { label: t("todayCollection"), value: formatMoney(d.todayCollection), href: `/payments?from=${d.today}&to=${d.today}` },
    ...(d.collection ? [{ label: t("monthCollection"), value: formatMoney(d.collection.month), href: `/payments?from=${d.month.from}&to=${d.month.to}` }] : []),
    { label: t("dues"), value: formatMoney(d.total_due), href: "/renewals?tab=dues" },
    { label: t("expiring"), value: d.week, href: "/renewals?tab=week" },
    { label: t("expired"), value: d.expired, href: "/renewals?tab=expired" },
    { label: t("joined"), value: d.joined, href: `/members?joinedFrom=${d.month.from}&joinedTo=${d.month.to}` },
  ];
  return (
    <>
      <PageHeader title={t("title")}><Button asChild><Link href="/members/new">{m("add")}</Link></Button></PageHeader>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((x) => (
          <li key={x.href}>
            <Link href={x.href} className="flex h-full flex-col justify-between gap-2 rounded-xl border bg-card p-4 hover:border-ring">
              <span className="text-sm text-muted-foreground">{x.label}</span>
              <span className="text-xl font-semibold tabular-nums sm:text-2xl">{x.value}</span>
            </Link>
          </li>
        ))}
      </ul>
      {d.collection && <CollectionChart data={d.collection.chart} />}
    </>
  );
}
