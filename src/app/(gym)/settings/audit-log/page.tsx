import { getTranslations } from "next-intl/server";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { listAudit } from "@/features/audit/service";
import { formatDateTime, isValidDate } from "@/lib/dates";
import { oneOf, pageNumber, param } from "@/lib/list";
import { readPage } from "@/lib/session";

const ENTITIES = ["member", "membership", "payment", "plan", "staff", "gym", "attendance", "subscription"] as const;

export default async function AuditPage({ searchParams }: PageProps<"/settings/audit-log">) {
  const params = await searchParams;
  const date = (key: string) => (isValidDate(param(params, key)) ? param(params, key) : "");
  const entity = oneOf(param(params, "entity"), ENTITIES);
  const f = { q: param(params, "q"), entity: entity ?? "", from: date("from"), to: date("to") };
  const page = pageNumber(params);
  const { rows, total } = await readPage("audit.view", (ctx) => listAudit(ctx, { q: f.q, entity, from: f.from || null, to: f.to || null, page }));
  const [t, a, e, c] = await Promise.all([getTranslations("audit"), getTranslations("auditActions"), getTranslations("auditEntities"), getTranslations("common")]);
  return (
    <>
      <PageHeader title={t("title")} />
      <ListToolbar action="/settings/audit-log" q={f.q} searchLabel={t("searchHint")} selects={[{ name: "entity", label: t("entity"), value: f.entity, options: ENTITIES.map((v) => ({ value: v, label: e(v) })) }]}
        dates={[{ name: "from", label: c("from"), value: f.from }, { name: "to", label: c("to"), value: f.to }]} />
      {rows.length === 0 ? <EmptyState message={t("empty")} filtered={Object.values(f).some(Boolean) || page > 1} clearHref="/settings/audit-log" /> : (
        <List>
          {rows.map((x) => (
            <li key={x.id} className="p-3">
              <p className="font-medium">{a(x.action)}</p>
              <p className="text-sm text-muted-foreground">{x.actor_name ?? c("platform")} · {formatDateTime(x.created_at)}</p>
              {(x.before !== null || x.after !== null) && <details className="mt-1 text-sm"><summary className="cursor-pointer text-primary">{t("details")}</summary><pre className="mt-1 overflow-x-auto rounded-lg bg-muted p-2 text-xs">{JSON.stringify({ ...(x.before ? { before: x.before } : {}), after: x.after }, null, 2)}</pre></details>}
            </li>
          ))}
        </List>
      )}
      <Pagination path="/settings/audit-log" params={f} page={page} total={total} />
    </>
  );
}
