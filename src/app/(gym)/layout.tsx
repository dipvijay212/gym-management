import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { Frame } from "@/components/shared/frame";
import type { NavItem } from "@/components/shared/nav";
import { formatDate } from "@/lib/dates";
import { can, type Permission } from "@/lib/permissions";
import { getShell } from "@/lib/session";
import { cn } from "@/lib/utils";

const ITEMS: (NavItem & { permission: Permission })[] = [
  { href: "/dashboard", label: "home", permission: "dashboard.view" },
  { href: "/members", label: "members", permission: "members.view" },
  { href: "/check-in", label: "checkin", permission: "attendance.checkin" },
  { href: "/renewals", label: "renewals", permission: "renewals.view" },
  { href: "/payments", label: "payments", permission: "payments.view" },
  { href: "/attendance", label: "attendance", permission: "attendance.view" },
  { href: "/members/import", label: "import", permission: "members.import" },
  { href: "/plans", label: "plans", permission: "plans.view" },
  { href: "/settings", label: "settings", permission: "settings.manage" },
  { href: "/settings/staff", label: "staff", permission: "staff.manage" },
  { href: "/settings/subscription", label: "subscription", permission: "subscription.view" },
  { href: "/settings/audit-log", label: "audit", permission: "audit.view" },
];

export default async function GymLayout({ children }: LayoutProps<"/">) {
  const shell = await getShell();
  const { access } = shell;
  if (access.state === "suspended") redirect("/suspended");
  const t = await getTranslations("access");
  const text = access.state === "trial" ? t("trialBanner", { days: access.daysLeft })
    : access.state === "grace" ? t("graceBanner", { date: formatDate(access.graceEndsOn) })
    : access.state === "readonly" ? t("readonlyBanner") : null;
  return (
    <Frame title={shell.gymName} subtitle={shell.userName} hasLogo={shell.hasLogo}
      items={ITEMS.filter((i) => can(shell.role, i.permission)).map(({ href, label }) => ({ href, label }))}
      banner={text && <p role="status" className={cn("no-print px-4 py-2 text-center text-sm font-medium", access.state === "trial" ? "bg-secondary" : "bg-amber-200 text-amber-950")}>{text}</p>}>
      {children}
    </Frame>
  );
}
