import { useTranslations } from "next-intl";
import Link from "next/link";
import { formatMoney } from "@/lib/money";

const month = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", month: "short" });
const compact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", notation: "compact", maximumFractionDigits: 1 });

/** One series, so no legend. Every bar shows its value and opens that month's payments. */
export function CollectionChart({ data }: { data: { from: string; to: string; amount: number }[] }) {
  const t = useTranslations("dashboard");
  const max = Math.max(1, ...data.map((d) => d.amount));
  return (
    <section className="mt-4 rounded-xl border bg-card p-4" aria-labelledby="collection-chart">
      <h2 id="collection-chart" className="font-semibold">{t("chart")}</h2>
      <p className="text-sm text-muted-foreground">{t("chartHint")}</p>
      <ol className="mt-4 flex h-52 items-stretch gap-1 sm:gap-3">
        {data.map((d) => {
          const label = month.format(new Date(d.from));
          return (
            <li key={d.from} className="min-w-0 flex-1">
              <Link href={`/payments?from=${d.from}&to=${d.to}`} title={`${label}: ${formatMoney(d.amount)}`} aria-label={`${label}: ${formatMoney(d.amount)}`}
                className="group flex h-full flex-col justify-end text-center text-xs">
                <span className="flex min-h-0 flex-1 flex-col items-center justify-end border-b border-input">
                  <span className="h-5 max-w-full truncate font-medium tabular-nums">{compact.format(d.amount / 100)}</span>
                  <span className="block w-full max-w-9 rounded-t bg-primary group-hover:bg-ring" style={{ height: `calc((100% - 1.25rem) * ${Math.max(0, d.amount / max)})` }} />
                </span>
                <span className="mt-1 text-muted-foreground">{label}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
