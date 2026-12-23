import { getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/shared/action-button";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Badge } from "@/components/ui/badge";
import { resendInviteAction, setStaffActiveAction } from "@/features/staff/actions";
import { AddStaff, DeactivateStaff, EditStaff } from "@/features/staff/components";
import { listStaff } from "@/features/staff/service";
import { oneOf, pageNumber, param } from "@/lib/list";
import { readPage } from "@/lib/session";

export default async function StaffPage({ searchParams }: PageProps<"/settings/staff">) {
  const params = await searchParams;
  const q = param(params, "q");
  const status = oneOf(param(params, "status"), ["active", "inactive"] as const);
  const page = pageNumber(params);
  const { rows, total } = await readPage("staff.manage", (ctx) => listStaff(ctx, { q, status, page }));
  const [t, c] = await Promise.all([getTranslations("staff"), getTranslations("common")]);
  return (
    <>
      <PageHeader title={t("title")}><AddStaff /></PageHeader>
      <ListToolbar action="/settings/staff" q={q} searchLabel={t("searchHint")} selects={[{ name: "status", label: c("status"), value: status ?? "", options: [{ value: "active", label: c("active") }, { value: "inactive", label: c("inactive") }] }]} />
      {rows.length === 0 ? <EmptyState message={t("empty")} filtered={Boolean(q || status || page > 1)} clearHref="/settings/staff" /> : (
        <List>
          {rows.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
              <div className="min-w-0"><p className="font-medium">{x.name} <Badge variant="secondary">{t(x.role)}</Badge> {!x.active && <Badge variant="destructive">{c("inactive")}</Badge>}</p><p className="truncate text-sm text-muted-foreground">{x.email}{x.phone && ` · ${x.phone}`}</p></div>
              {x.role === "staff" && (
                <div className="flex flex-wrap gap-2">
                  <EditStaff staff={{ id: x.id, name: x.name, phone: x.phone }} />
                  {x.active ? <><ActionButton size="sm" action={resendInviteAction} input={{ id: x.id }} success={t("resent")}>{t("resend")}</ActionButton><DeactivateStaff id={x.id} /></>
                    : <ActionButton size="sm" action={setStaffActiveAction} input={{ id: x.id, isActive: true }} success={c("saved")}>{c("activate")}</ActionButton>}
                </div>
              )}
            </li>
          ))}
        </List>
      )}
      <Pagination path="/settings/staff" params={{ q, status: status ?? "" }} page={page} total={total} />
    </>
  );
}
