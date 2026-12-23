import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { MemberAvatar, StatusBadge } from "@/components/shared/member-bits";
import { Button } from "@/components/ui/button";
import { listMembers, MEMBER_FILTERS } from "@/features/members/service";
import { formatDate, isValidDate } from "@/lib/dates";
import { oneOf, pageNumber, param } from "@/lib/list";
import { formatMoney } from "@/lib/money";
import { readPage } from "@/lib/session";

export async function generateMetadata() {
  return { title: (await getTranslations("members"))("title") };
}

export default async function MembersPage({ searchParams }: PageProps<"/members">) {
  const params = await searchParams;
  const date = (key: string) => (isValidDate(param(params, key)) ? param(params, key) : "");
  const f = { q: param(params, "q"), status: param(params, "status"), joinedFrom: date("joinedFrom"), joinedTo: date("joinedTo") };
  const status = oneOf(f.status, MEMBER_FILTERS);
  const page = pageNumber(params);
  const { rows, total } = await readPage("members.view", (ctx) => listMembers(ctx, { q: f.q, status, joinedFrom: f.joinedFrom || null, joinedTo: f.joinedTo || null, page }));
  const [t, c, s] = await Promise.all([getTranslations("members"), getTranslations("common"), getTranslations("status")]);
  return (
    <>
      <PageHeader title={t("title")}><Button asChild><Link href="/members/new">{t("add")}</Link></Button></PageHeader>
      <ListToolbar action="/members" q={f.q} searchLabel={t("searchHint")}
        selects={[{ name: "status", label: c("status"), value: status ?? "", options: MEMBER_FILTERS.map((v) => ({ value: v, label: s(v) })) }]}
        dates={[{ name: "joinedFrom", label: `${t("joinedBetween")}: ${c("from")}`, value: f.joinedFrom }, { name: "joinedTo", label: c("to"), value: f.joinedTo }]} />
      {rows.length === 0 ? (
        <EmptyState message={t("empty")} filtered={Object.values(f).some(Boolean) || page > 1} clearHref="/members"><Button asChild><Link href="/members/new">{t("add")}</Link></Button></EmptyState>
      ) : (
        <List>
          {rows.map((m) => (
            <li key={m.id}>
              <Link href={`/members/${m.id}`} className="flex items-center gap-3 p-3 hover:bg-accent">
                <MemberAvatar id={m.id} name={m.name} hasPhoto={m.has_photo} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{m.name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{m.code} · {m.phone}</span>
                  {m.end_date && <span className="block truncate text-sm text-muted-foreground">{m.plan_name} · {formatDate(m.end_date)}</span>}
                </span>
                <span className="grid shrink-0 justify-items-end gap-1">
                  <StatusBadge status={m.status} />
                  {m.due > 0 && <span className="text-sm font-medium text-destructive">{t("due", { amount: formatMoney(m.due) })}</span>}
                </span>
              </Link>
            </li>
          ))}
        </List>
      )}
      <Pagination path="/members" params={{ ...f, status: status ?? "" }} page={page} total={total} />
    </>
  );
}
