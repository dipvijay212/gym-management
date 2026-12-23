import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Badge } from "@/components/ui/badge";
import { countGymStates, GYM_STATES, listGyms } from "@/features/saas/service";
import { formatDate, formatDateTime } from "@/lib/dates";
import { oneOf, pageNumber, param } from "@/lib/list";
import { requireSuperAdmin } from "@/lib/session";

export default async function GymsPage({ searchParams }: PageProps<"/admin/gyms">) {
  await requireSuperAdmin();
  const params = await searchParams;
  const q = param(params, "q");
  const state = oneOf(param(params, "state"), GYM_STATES);
  const page = pageNumber(params);
  const [{ rows, total }, counts, t, a, c] = await Promise.all([listGyms({ q, state, page }), countGymStates(), getTranslations("admin"), getTranslations("access"), getTranslations("common")]);
  return (
    <>
      <PageHeader title={t("gyms")} />
      <ListToolbar action="/admin/gyms" q={q} searchLabel={t("searchGyms")} selects={[{ name: "state", label: c("status"), value: state ?? "", options: GYM_STATES.map((v) => ({ value: v, label: `${a(v)} (${counts[v]})` })) }]} />
      {rows.length === 0 ? <EmptyState message={t("noGyms")} filtered={Boolean(q || state || page > 1)} clearHref="/admin/gyms" /> : (
        <List>
          {rows.map((g) => (
            <li key={g.id}><Link href={`/admin/gyms/${g.id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-accent">
              <span className="min-w-0"><span className="block truncate font-medium">{g.name}</span><span className="block text-sm text-muted-foreground">{g.city} · {t("members", { count: g.members })}</span><span className="block text-sm text-muted-foreground">{t("lastActive", { time: formatDateTime(g.last_activity_at) })}</span></span>
              <span className="grid shrink-0 justify-items-end gap-1 text-sm"><Badge variant={g.state === "suspended" || g.state === "readonly" ? "destructive" : "secondary"}>{a(g.state)}</Badge>{g.ends_on && t("endsOn", { date: formatDate(g.ends_on) })}</span>
            </Link></li>
          ))}
        </List>
      )}
      <Pagination path="/admin/gyms" params={{ q, state: state ?? "" }} page={page} total={total} />
    </>
  );
}
