import type { ReactNode } from "react";
import { BottomBar, Sidebar, type NavItem } from "./nav";

export function Frame({ title, subtitle, hasLogo, items, banner, children }: { title: string; subtitle: string; hasLogo?: boolean; items: NavItem[]; banner?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className="no-print sticky top-0 hidden h-dvh flex-col gap-4 overflow-y-auto border-r bg-card p-4 md:flex">
        <Brand title={title} subtitle={subtitle} hasLogo={hasLogo} />
        <Sidebar items={items} />
      </aside>
      <div className="min-w-0">
        <header className="no-print border-b bg-card px-4 py-2 md:hidden"><Brand title={title} subtitle={subtitle} hasLogo={hasLogo} /></header>
        {banner}
        <main className="mx-auto max-w-5xl px-4 pt-4 pb-28 md:px-6 md:pt-6 md:pb-10">{children}</main>
      </div>
      <BottomBar items={items} />
    </div>
  );
}

function Brand({ title, subtitle, hasLogo }: { title: string; subtitle: string; hasLogo?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {hasLogo && <img src="/api/logo" alt="" className="size-9 rounded-lg object-contain" />}
      <div className="min-w-0"><p className="truncate font-semibold">{title}</p><p className="truncate text-xs text-muted-foreground">{subtitle}</p></div>
    </div>
  );
}
