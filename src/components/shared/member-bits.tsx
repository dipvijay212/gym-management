import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { OverviewStatus } from "@/features/members/service";
import { cn } from "@/lib/utils";

const TONES: Record<OverviewStatus | "archived", string> = {
  active: "bg-emerald-100 text-emerald-900",
  expiring: "bg-amber-100 text-amber-950",
  expired: "bg-red-100 text-red-900",
  upcoming: "bg-sky-100 text-sky-900",
  cancelled: "bg-zinc-200 text-zinc-800",
  none: "bg-zinc-100 text-zinc-700",
  archived: "bg-zinc-200 text-zinc-800",
};

export function StatusBadge({ status }: { status: OverviewStatus | "archived" }) {
  const t = useTranslations("status");
  return <Badge className={TONES[status]}>{t(status)}</Badge>;
}

export function MemberAvatar({ id, name, hasPhoto, className }: { id: string; name: string; hasPhoto: boolean; className?: string }) {
  const t = useTranslations("common");
  const base = cn("size-11 shrink-0 rounded-full object-cover", className);
  if (hasPhoto) {
    // Served by our own permission-checked route, so next/image optimisation must not cache it.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/api/photos/${id}`} alt={t("photoOf", { name })} className={base} loading="lazy" />;
  }
  const initials = name.split(/\s+/).slice(0, 2).map((w) => [...w][0]).join("").toUpperCase();
  return <span aria-hidden className={cn(base, "grid place-items-center bg-secondary text-sm font-semibold text-secondary-foreground")}>{initials}</span>;
}
