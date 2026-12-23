import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { ActionButton } from "@/components/shared/action-button";
import { PageHeader } from "@/components/shared/list-parts";
import { Badge } from "@/components/ui/badge";
import { reactivateGymAction } from "@/features/saas/actions";
import { RecordPayment, SuspendGym, VoidSubscription } from "@/features/saas/components";
import { activeSaasPlans, getGym } from "@/features/saas/service";
import { formatDate, formatDateTime, todayIst } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { requireSuperAdmin } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

export default async function GymPage({ params }: PageProps<"/admin/gyms/[id]">) {
  await requireSuperAdmin();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const [data, plans, t] = await Promise.all([getGym(id), activeSaasPlans(), getTranslations()]);
  if (!data) notFound();
  const { gym, owner, access, history } = data;
  const rows: [string, string][] = [
    [t("admin.owner"), owner ? `${owner.name} · ${owner.email}` : "–"], [t("gym.phone"), gym.phone], [t("gym.address"), `${gym.address}, ${gym.city}, ${gym.state} ${gym.pincode}`],
    [t("nav.members"), String(data.members)], [t("subscription.endsOn"), formatDate(access.endsOn)], [t("admin.lastActive", { time: "" }).trim(), formatDateTime(gym.lastActivityAt)],
    ...(gym.suspendReason ? [[t("common.reason"), gym.suspendReason] as [string, string]] : []),
  ];
  return (
    <div className="grid gap-4">
      <PageHeader title={gym.name}><Badge variant={access.canWrite ? "secondary" : "destructive"}>{t(`access.${access.state}`)}</Badge></PageHeader>
      <dl className="grid gap-3 rounded-xl border bg-card p-4 text-sm md:grid-cols-2">{rows.map(([k, v]) => <div key={k}><dt className="text-muted-foreground">{k}</dt><dd>{v}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-2">
        {plans.length > 0 ? <RecordPayment gymId={id} plans={plans} today={todayIst()} /> : <p className="text-sm">{t("admin.noPlans")}</p>}
        {gym.suspendedAt ? <ActionButton action={reactivateGymAction} input={{ gymId: id }} success={t("admin.reactivated")}>{t("admin.reactivate")}</ActionButton> : <SuspendGym gymId={id} />}
      </div>
      <section className="rounded-xl border bg-card">
        <h2 className="border-b px-4 py-3 font-semibold">{t("admin.history")}</h2>
        <ul className="divide-y">
          {history.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
              <div><p className="font-medium">{h.plan_name} {h.voided && <Badge variant="destructive">{t("admin.voided")}</Badge>}</p><p className="text-muted-foreground">{formatDate(h.starts_on)} – {formatDate(h.ends_on)}</p>
                {h.amount !== null && <p>{formatMoney(h.amount)} · {t(`methods.${h.method!}`)}{h.reference_no && ` · ${h.reference_no}`} · {formatDate(h.paid_on)}</p>}{h.void_reason && <p>{t("common.reason")}: {h.void_reason}</p>}</div>
              {h.kind === "paid" && !h.voided && <VoidSubscription gymId={id} subscriptionId={h.id} />}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
