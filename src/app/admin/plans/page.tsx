import { getTranslations } from "next-intl/server";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Badge } from "@/components/ui/badge";
import { SaasPlanDialog } from "@/features/saas/components";
import { listSaasPlans } from "@/features/saas/service";
import { oneOf, pageNumber, param } from "@/lib/list";
import { formatMoney } from "@/lib/money";
import { requireSuperAdmin } from "@/lib/session";

export default async function SaasPlansPage({ searchParams }: PageProps<"/admin/plans">) {
  await requireSuperAdmin();
  const params = await searchParams;
  const q = param(params, "q");
  const status = oneOf(param(params, "status"), ["active", "inactive"] as const);
  const page = pageNumber(params);
  const [{ rows, total }, t, c, d, s] = await Promise.all([listSaasPlans({ q, status, page }), getTranslations("admin"), getTranslations("common"), getTranslations("duration"), getTranslations("subscription")]);
  return (
    <>
      <PageHeader title={t("plans")}><SaasPlanDialog /></PageHeader>
      <ListToolbar action="/admin/plans" q={q} searchLabel={t("searchPlans")} selects={[{ name: "status", label: c("status"), value: status ?? "", options: [{ value: "active", label: c("active") }, { value: "inactive", label: c("inactive") }] }]} />
      {rows.length === 0 ? <EmptyState message={t("noSaasPlans")} filtered={Boolean(q || status || page > 1)} clearHref="/admin/plans" /> : (
        <List>
          {rows.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 p-3">
              <div><p className="font-medium">{p.name} {!p.isActive && <Badge variant="secondary">{c("inactive")}</Badge>}</p><p className="text-sm text-muted-foreground">{formatMoney(p.pricePaise)} · {d("month", { count: p.durationMonths })} · {p.memberLimit === null ? s("noLimit") : t("upTo", { count: p.memberLimit })}</p></div>
              <SaasPlanDialog plan={p} />
            </li>
          ))}
        </List>
      )}
      <Pagination path="/admin/plans" params={{ q, status: status ?? "" }} page={page} total={total} />
    </>
  );
}
