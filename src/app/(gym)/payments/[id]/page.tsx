import { FileTextIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/list-parts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RefundPayment, VoidPayment } from "@/features/payments/components";
import { getPayment, listReversals } from "@/features/payments/service";
import { receiptLabel } from "@/lib/counters";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { readPage } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

export default async function PaymentPage({ params }: PageProps<"/payments/[id]">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { p, reversals, canReverse } = await readPage("payments.view", async (ctx) => ({ p: await getPayment(ctx, id), reversals: await listReversals(ctx, id), canReverse: can(ctx.actor.role, "payments.reverse") }));
  if (!p) notFound();
  const [t, r, m, c] = await Promise.all([getTranslations("payments"), getTranslations("receipt"), getTranslations("methods"), getTranslations("common")]);
  const rows: [string, string | null][] = [
    [r("member"), `${p.member_name} (${p.member_code})`], [r("plan"), p.plan_name], [r("period"), `${formatDate(p.start_date)} – ${formatDate(p.end_date)}`], [r("total"), formatMoney(p.membership_total)],
    [r("method"), m(p.method)], [r("reference"), p.reference_no], [r("balance"), formatMoney(p.balance_after)], [r("collectedBy"), p.collected_by],
  ];
  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <PageHeader title={`${t("receipt")} ${receiptLabel(p.receipt_period, p.receipt_no)}`} />
      <section className="rounded-xl border bg-card p-4">
        <div className="flex items-start justify-between border-b pb-3">
          <div><p className={p.voided ? "text-3xl font-semibold text-muted-foreground line-through" : "text-3xl font-semibold"}>{formatMoney(p.amount)}</p><p className="text-muted-foreground">{formatDate(p.paid_on)}</p></div>
          {p.voided ? <Badge variant="destructive">{t("voided")}</Badge> : p.refunded > 0 && <Badge variant="destructive">{t("refunded", { amount: formatMoney(p.refunded) })}</Badge>}
        </div>
        <dl className="mt-3 grid gap-2 text-sm">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
      </section>
      <div className="flex flex-wrap gap-2">
        <Button asChild><a href={`/api/receipts/${p.id}`} target="_blank" rel="noreferrer"><FileTextIcon />{t("download")}</a></Button>
        <Button variant="outline" asChild><Link href={`/members/${p.member_id}`}>{t("viewMember")}</Link></Button>
        {canReverse && !p.voided && p.refunded < p.amount && <RefundPayment paymentId={p.id} max={p.amount - p.refunded} />}
        {canReverse && !p.voided && p.refunded === 0 && <VoidPayment paymentId={p.id} />}
      </div>
      {reversals.length > 0 && (
        <section className="rounded-xl border bg-card">
          <h2 className="border-b px-4 py-3 font-semibold">{t("corrections")}</h2>
          <ul className="divide-y">{reversals.map((x) => <li key={x.id} className="grid gap-0.5 p-4 text-sm"><span className="flex justify-between font-medium"><span>{t(x.type)}</span><span>– {formatMoney(x.amount)}</span></span><span>{c("reason")}: {x.reason}</span><span className="text-muted-foreground">{formatDateTime(x.created_at)} · {x.by_name}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}
