import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/list-parts";
import { Button } from "@/components/ui/button";
import { getMemberRecord, memberOverview } from "@/features/members/service";
import { RenewForm } from "@/features/memberships/components";
import { nextStartDate } from "@/features/memberships/service";
import { listActivePlans } from "@/features/plans/service";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { readPage } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

export default async function RenewPage({ params }: PageProps<"/members/[id]/renew">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const data = await readPage("memberships.sell", async (ctx) => {
    const member = await getMemberRecord(ctx, id);
    if (!member) return null;
    const plans = await listActivePlans(ctx);
    const overview = await memberOverview(ctx, id);
    const last = overview.membership_id ? overview.plan_name : null;
    // The member's current plan comes first, so a normal renewal needs one tap.
    plans.sort((a, b) => Number(b.name === last) - Number(a.name === last));
    return { member, plans, overview, startDate: await nextStartDate(ctx, id), today: ctx.today, canAddPlan: can(ctx.actor.role, "plans.manage") };
  });
  if (!data) notFound();
  if (data.member.archivedAt) redirect(`/members/${id}`);
  const t = await getTranslations();
  const { overview, plans } = data;
  const firstSale = overview.last_end_date === null;
  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <PageHeader title={firstSale ? t("sale.sell") : t("sale.renewTitle")} />
      <p className="-mt-3 text-muted-foreground">
        {data.member.name} · {data.member.code}{overview.last_end_date && ` · ${overview.last_end_date < data.today ? t("members.endedOn", { date: formatDate(overview.last_end_date) }) : t("members.validTill", { date: formatDate(overview.last_end_date) })}`}
        {overview.due > 0 && <span className="font-medium text-destructive"> · {t("members.due", { amount: formatMoney(overview.due) })}</span>}
      </p>
      {plans.length > 0 ? <RenewForm memberId={id} plans={plans} startDate={data.startDate} today={data.today} firstSale={firstSale} />
        : <><p>{t("sale.noPlans")}</p>{data.canAddPlan && <Button asChild><Link href="/plans">{t("sale.addPlan")}</Link></Button>}</>}
    </div>
  );
}
