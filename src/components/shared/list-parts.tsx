import { ChevronLeftIcon, ChevronRightIcon, InboxIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { PAGE_SIZE } from "@/lib/list";

export function PageHeader({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function EmptyState({ message, filtered, clearHref, children }: { message: string; filtered?: boolean; clearHref?: string; children?: ReactNode }) {
  const t = useTranslations("common");
  return (
    <div className="grid justify-items-center gap-3 rounded-xl border border-dashed px-4 py-12 text-center">
      <InboxIcon className="size-8 text-muted-foreground" aria-hidden />
      <p className="text-muted-foreground">{filtered ? t("emptyFiltered") : message}</p>
      {filtered && clearHref ? <Button variant="outline" asChild><Link href={clearHref}>{t("clearFilters")}</Link></Button> : children}
    </div>
  );
}

/** A bordered list. Rows are cards on a phone and lines on a wide screen. */
export function List({ children }: { children: ReactNode }) {
  return <ul className="divide-y overflow-hidden rounded-xl border bg-card">{children}</ul>;
}

export function Pagination({ path, params, page, total }: { path: string; params: Record<string, string>; page: number; total: number }) {
  const t = useTranslations("common");
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (n: number) => `${path}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), page: String(n) })}`;
  return (
    <nav className="mt-4 flex items-center justify-between gap-2 text-sm text-muted-foreground" aria-label={t("page", { page, pages })}>
      <span>{t("results", { count: total })}</span>
      {pages > 1 && (
        <span className="flex items-center gap-2">
          {page > 1 && <Button variant="outline" size="icon" asChild><Link href={href(page - 1)} aria-label={t("previous")}><ChevronLeftIcon /></Link></Button>}
          {t("page", { page, pages })}
          {page < pages && <Button variant="outline" size="icon" asChild><Link href={href(page + 1)} aria-label={t("next")}><ChevronRightIcon /></Link></Button>}
        </span>
      )}
    </nav>
  );
}
