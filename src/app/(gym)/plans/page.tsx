import { getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Badge } from "@/components/ui/badge";
import { setPlanActiveAction } from "@/features/plans/actions";
import { PlanDialog } from "@/features/plans/components";
import { listPlans } from "@/features/plans/service";
import { oneOf, pageNumber, param } from "@/lib/list";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { readPage } from "@/lib/session";

export default async function PlansPage({ searchParams }: PageProps<"/plans">) {
  const params = await searchParams;
  const q = param(params, "q");
  const status = oneOf(param(params, "status"), ["active", "inactive"] as const);
  const page = pageNumber(params);
  const { rows, total, manage } = await readPage("plans.view", async (ctx) => ({ ...(await listPlans(ctx, { q, status, page })), manage: can(ctx.actor.role, "plans.manage") }));
  const [t, c, d] = await Promise.all([getTranslations("plans"), getTranslations("common"), getTranslations("duration")]);
  return (
    <>
      <PageHeader title={t("title")}>{manage && <PlanDialog />}</PageHeader>
      <ListToolbar action="/plans" q={q} searchLabel={t("searchHint")} selects={[{ name: "status", label: c("status"), value: status ?? "", options: [{ value: "active", label: c("active") }, { value: "inactive", label: c("inactive") }] }]} />
      {rows.length === 0 ? <EmptyState message={t("empty")} filtered={Boolean(q || status || page > 1)} clearHref="/plans" /> : (
        <List>
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div><p className="font-medium">{p.name} {!p.isActive && <Badge variant="secondary">{c("inactive")}</Badge>}</p>
                <p className="text-sm text-muted-foreground">{d(p.durationUnit, { count: p.durationValue })} · {formatMoney(p.pricePaise)}{p.joiningFeePaise > 0 && ` · ${t("joiningFee")} ${formatMoney(p.joiningFeePaise)}`}</p></div>
              {manage && <div className="flex gap-2"><PlanDialog plan={p} /><ActionButton size="sm" variant="ghost" action={setPlanActiveAction} input={{ id: p.id, isActive: !p.isActive }} success={c("saved")}>{p.isActive ? c("deactivate") : c("activate")}</ActionButton></div>}
            </li>
          ))}
        </List>
      )}
      <Pagination path="/plans" params={{ q, status: status ?? "" }} page={page} total={total} />
    </>
  );
}
