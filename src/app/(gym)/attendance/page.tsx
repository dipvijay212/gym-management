import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { Badge } from "@/components/ui/badge";
import { listAttendance } from "@/features/attendance/service";
import { formatDateTime, isValidDate } from "@/lib/dates";
import { oneOf, pageNumber, param } from "@/lib/list";
import { readPage } from "@/lib/session";

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const params = await searchParams;
  const date = (key: string) => (isValidDate(param(params, key)) ? param(params, key) : "");
  const kind = oneOf(param(params, "kind"), ["normal", "override"] as const);
  const f = { q: param(params, "q"), kind: kind ?? "", from: date("from"), to: date("to") };
  const page = pageNumber(params);
  const { rows, total } = await readPage("attendance.view", (ctx) => listAttendance(ctx, { q: f.q, kind, from: f.from || null, to: f.to || null, page }));
  const [t, c, m] = await Promise.all([getTranslations("attendance"), getTranslations("common"), getTranslations("members")]);
  return (
    <>
      <PageHeader title={t("title")} />
      <ListToolbar action="/attendance" q={f.q} searchLabel={m("searchHint")}
        selects={[{ name: "kind", label: t("kind"), value: f.kind, options: [{ value: "normal", label: t("normal") }, { value: "override", label: t("override") }] }]}
        dates={[{ name: "from", label: c("from"), value: f.from }, { name: "to", label: c("to"), value: f.to }]} />
      {rows.length === 0 ? <EmptyState message={t("empty")} filtered={Object.values(f).some(Boolean) || page > 1} clearHref="/attendance" /> : (
        <List>
          {rows.map((a) => (
            <li key={a.id}>
              <Link href={`/members/${a.member_id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-accent">
                <span className="min-w-0"><span className="block truncate font-medium">{a.member_name}</span><span className="block text-sm text-muted-foreground">{a.member_code} · {formatDateTime(a.checked_in_at)}</span>
                  {a.override_reason && <span className="block text-sm">{c("reason")}: {a.override_reason}</span>}</span>
                <span className="grid shrink-0 justify-items-end gap-1 text-sm text-muted-foreground"><Badge variant={a.override_reason ? "destructive" : "secondary"}>{a.override_reason ? t("override") : t(a.method)}</Badge>{a.by_name && t("by", { name: a.by_name })}</span>
              </Link>
            </li>
          ))}
        </List>
      )}
      <Pagination path="/attendance" params={f} page={page} total={total} />
    </>
  );
}
