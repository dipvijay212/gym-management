"use client";
import {
  BanknoteIcon, BuildingIcon, CalendarCheckIcon, CreditCardIcon, HistoryIcon, HouseIcon, LayersIcon, LogOutIcon, MenuIcon, RefreshCwIcon,
  ScanLineIcon, SettingsIcon, UploadIcon, UserCogIcon, UsersIcon, type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import type messages from "@/messages/en.json";

export interface NavItem { href: string; label: keyof typeof messages.nav }
const ICONS: Partial<Record<NavItem["label"], LucideIcon>> = {
  home: HouseIcon, members: UsersIcon, checkin: ScanLineIcon, renewals: RefreshCwIcon, payments: BanknoteIcon, attendance: CalendarCheckIcon,
  plans: LayersIcon, settings: SettingsIcon, staff: UserCogIcon, subscription: CreditCardIcon, audit: HistoryIcon, import: UploadIcon, gyms: BuildingIcon, saasPlans: LayersIcon,
};

function useIsCurrent(items: NavItem[]) {
  const path = usePathname();
  // The longest match wins, so /settings/staff does not also light up /settings.
  const best = items.filter((i) => path === i.href || path.startsWith(`${i.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  return (href: string) => best?.href === href;
}

function NavLink({ item, current, onClick }: { item: NavItem; current: boolean; onClick?: () => void }) {
  const t = useTranslations("nav");
  const Icon = ICONS[item.label]!;
  return (
    <Link href={item.href} onClick={onClick} aria-current={current ? "page" : undefined}
      className={cn("flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-accent md:min-h-9", current && "bg-accent text-primary")}>
      <Icon className="size-5" aria-hidden />{t(item.label)}
    </Link>
  );
}

function SignOut() {
  const t = useTranslations("common");
  return (
    <button type="button" className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium hover:bg-accent md:min-h-9"
      onClick={async () => {
        await authClient.signOut();
        // A full page load on purpose: nothing private stays in memory after logging out.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("/login");
      }}>
      <LogOutIcon className="size-5" aria-hidden />{t("signOut")}
    </button>
  );
}

export function Sidebar({ items }: { items: NavItem[] }) {
  const t = useTranslations("nav");
  const isCurrent = useIsCurrent(items);
  return (
    <nav aria-label={t("main")} className="grid gap-1">
      {items.map((i) => <NavLink key={i.href} item={i} current={isCurrent(i.href)} />)}
      <SignOut />
    </nav>
  );
}

/** Phone bar: the first four items, then everything else under "More". */
export function BottomBar({ items }: { items: NavItem[] }) {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const isCurrent = useIsCurrent(items);
  const main = items.slice(0, 4);
  const rest = items.slice(4);
  const cell = "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium text-muted-foreground";
  return (
    <nav aria-label={t("main")} className="no-print fixed inset-x-0 bottom-0 z-40 flex border-t bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      {main.map((i) => {
        const Icon = ICONS[i.label]!;
        const current = isCurrent(i.href);
        return <Link key={i.href} href={i.href} aria-current={current ? "page" : undefined} className={cn(cell, current && "text-primary")}><Icon className="size-5" aria-hidden />{t(i.label)}</Link>;
      })}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button variant="ghost" className={cn(cell, "h-auto rounded-none md:h-auto", rest.some((i) => isCurrent(i.href)) && "text-primary")}><MenuIcon className="size-5" aria-hidden />{t("more")}</Button>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader><DialogTitle>{t("more")}</DialogTitle></DialogHeader>
          <div className="grid gap-1">
            {rest.map((i) => <NavLink key={i.href} item={i} current={isCurrent(i.href)} onClick={() => setOpen(false)} />)}
            <SignOut />
          </div>
        </DialogContent>
      </Dialog>
    </nav>
  );
}
