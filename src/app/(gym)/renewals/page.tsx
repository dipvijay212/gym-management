import { PhoneIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { MemberAvatar } from "@/components/shared/member-bits";
import { Button } from "@/components/ui/button";
import { CollectPayment } from "@/features/payments/components";
import { AddFollowUp } from "@/features/renewals/components";
import { listRenewals, RENEWAL_TABS, renewalCounts } from "@/features/renewals/service";
import { daysBetween, formatDate } from "@/lib/dates";
import { oneOf, pageNumber, param } from "@/lib/list";
import { formatMoney } from "@/lib/money";
import { readPage } from "@/lib/session";
import { cn } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("renewals"))("title") };
}

export default async function RenewalsPage({ searchParams }: PageProps<"/renewals">) {
  const params = await searchParams;
  const tab = oneOf(param(params, "tab"), RENEWAL_TABS) ?? "week";
  const followUp = oneOf(param(params, "followUp"), ["due", "none"] as const);
  const q = param(params, "q");
  const page = pageNumber(params);
  const { list, counts, today } = await readPage("renewals.view", async (ctx) => ({ list: await listRenewals(ctx, { tab, q, followUp, page }), counts: await renewalCounts(ctx), today: ctx.today }));
  const [t, m, s, c] = await Promise.all([getTranslations("renewals"), getTranslations("members"), getTranslations("sale"), getTranslations("common")]);
  const empty = { week: t("emptyWeek"), today: t("emptyToday"), expired: t("emptyExpired"), dues: t("emptyDues") }[tab];
  const when = (end: string) => {
    const days = daysBetween(today, end);
    return days === 0 ? t("endsToday") : days > 0 ? t("endsIn", { days }) : t("endedAgo", { days: -days });
  };
  return (
    <>
      <PageHeader title={t("title")} />
      <nav className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-secondary p-1" aria-label={t("title")}>
        {RENEWAL_TABS.map((x) => (
          <Link key={x} href={`/renewals?tab=${x}`} aria-current={x === tab ? "page" : undefined}
            className={cn("grid min-h-14 content-center rounded-lg px-1 text-center text-xs font-medium sm:text-sm", x === tab && "bg-card text-primary shadow-sm")}>
            <span className="text-lg font-semibold tabular-nums">{counts[x]}</span>{t(x)}
          </Link>
        ))}
      </nav>
      <ListToolbar action="/renewals" q={q} searchLabel={m("searchHint")} hidden={{ tab }}
        selects={[{ name: "followUp", label: t("followUpFilter"), value: followUp ?? "", options: [{ value: "due", label: t("followUpDue") }, { value: "none", label: t("followUpNone") }] }]} />
      {list.rows.length === 0 ? <EmptyState message={empty} filtered={Boolean(q || followUp || page > 1)} clearHref={`/renewals?tab=${tab}`} /> : (
        <List>
          {list.rows.map((x) => (
            <li key={x.id} className="grid gap-3 p-3 md:grid-cols-[1fr_auto] md:items-center">
              <div className="flex min-w-0 items-center gap-3">
                <MemberAvatar id={x.id} name={x.name} hasPhoto={x.has_photo} />
                <div className="min-w-0">
                  <Link href={`/members/${x.id}`} className="block truncate font-medium hover:underline">{x.name}</Link>
                  {x.end_date && <p className="text-sm text-muted-foreground">{x.plan_name} · {when(x.end_date)}</p>}
                  {x.due > 0 && <p className="text-sm font-medium text-destructive">{m("due", { amount: formatMoney(x.due) })}{x.next_due_date && ` · ${t("dueOn", { date: formatDate(x.next_due_date) })}`}</p>}
                  {x.last_note && <p className="text-sm">{x.last_note}{x.next_follow_up_on && <span className={x.next_follow_up_on <= today ? "font-medium text-destructive" : "text-muted-foreground"}> · {t("nextOn", { date: formatDate(x.next_follow_up_on) })}</span>}</p>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" asChild><Link href={`/members/${x.id}/renew`}>{s("renew")}</Link></Button>
                {x.due_membership_id && <CollectPayment membershipId={x.due_membership_id} due={x.due_membership_amount!} today={today} short size="sm" />}
                <Button size="sm" variant="outline" asChild><a href={`tel:+91${x.phone}`}><PhoneIcon />{c("call")}</a></Button>
                <AddFollowUp memberId={x.id} name={x.name} today={today} />
              </div>
            </li>
          ))}
        </List>
      )}
      <Pagination path="/renewals" params={{ tab, q, followUp: followUp ?? "" }} page={page} total={list.total} />
    </>
  );
}
