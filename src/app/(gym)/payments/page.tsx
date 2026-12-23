import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { EmptyState, List, PageHeader, Pagination } from "@/components/shared/list-parts";
import { ListToolbar } from "@/components/shared/list-toolbar";
import { listPayments, netCollection, PAYMENT_METHODS, PAYMENT_TYPES } from "@/features/payments/service";
import { receiptLabel } from "@/lib/counters";
import { formatDate, isValidDate } from "@/lib/dates";
import { oneOf, pageNumber, param } from "@/lib/list";
import { formatMoney } from "@/lib/money";
import { can } from "@/lib/permissions";
import { readPage } from "@/lib/session";

export default async function PaymentsPage({ searchParams }: PageProps<"/payments">) {
  const params = await searchParams;
  const date = (key: string) => (isValidDate(param(params, key)) ? param(params, key) : "");
  const method = oneOf(param(params, "method"), PAYMENT_METHODS);
  const type = oneOf(param(params, "type"), PAYMENT_TYPES);
  const f = { q: param(params, "q"), method: method ?? "", type: type ?? "", from: date("from"), to: date("to") };
  const page = pageNumber(params);
  const { list, net } = await readPage("payments.view", async (ctx) => {
    const filter = { q: f.q, method, type, from: f.from || null, to: f.to || null };
    // Staff see one day's total, which they need for cash-up. Longer totals are for the owner.
    const showNet = can(ctx.actor.role, "collection.view") || (f.from !== "" && f.from === f.to);
    return { list: await listPayments(ctx, { ...filter, page }), net: showNet ? await netCollection(ctx, filter) : null };
  });
  const [t, c, m] = await Promise.all([getTranslations("payments"), getTranslations("common"), getTranslations("methods")]);
  return (
    <>
      <PageHeader title={t("title")}>{net !== null && <p className="text-right"><span className="block text-xs text-muted-foreground">{t("net")}</span><b className="text-lg tabular-nums">{formatMoney(net)}</b></p>}</PageHeader>
      <ListToolbar action="/payments" q={f.q} searchLabel={t("searchHint")}
        selects={[{ name: "method", label: t("method"), value: f.method, options: PAYMENT_METHODS.map((v) => ({ value: v, label: m(v) })) }, { name: "type", label: t("type"), value: f.type, options: PAYMENT_TYPES.map((v) => ({ value: v, label: t(v) })) }]}
        dates={[{ name: "from", label: c("from"), value: f.from }, { name: "to", label: c("to"), value: f.to }]} />
      {list.rows.length === 0 ? <EmptyState message={t("empty")} filtered={Object.values(f).some(Boolean) || page > 1} clearHref="/payments" /> : (
        <List>
          {list.rows.map((x) => (
            <li key={x.id}>
              <Link href={`/payments/${x.original_id}`} className="flex items-center justify-between gap-3 p-3 hover:bg-accent">
                <span className="min-w-0"><span className="block truncate font-medium">{x.member_name}</span><span className="block text-sm text-muted-foreground">{x.type !== "payment" && `${t(x.type)} · `}{receiptLabel(x.receipt_period, x.receipt_no)} · {formatDate(x.paid_on)}</span></span>
                <span className="shrink-0 text-right">
                  <span className={x.type !== "payment" ? "block text-destructive" : x.is_voided ? "block text-muted-foreground line-through" : "block font-medium"}>{x.type !== "payment" && "– "}{formatMoney(x.amount)}</span>
                  <span className="text-sm text-muted-foreground">{x.is_voided ? t("voided") : m(x.method)}</span>
                </span>
              </Link>
            </li>
          ))}
        </List>
      )}
      <Pagination path="/payments" params={f} page={page} total={list.total} />
    </>
  );
}
