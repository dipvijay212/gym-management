import { getTranslations } from "next-intl/server";
import { Frame } from "@/components/shared/frame";
import { requireSuperAdmin } from "@/lib/session";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await requireSuperAdmin();
  const c = await getTranslations("common");
  return <Frame title={c("platform")} subtitle={user.name} items={[{ href: "/admin/gyms", label: "gyms" }, { href: "/admin/plans", label: "saasPlans" }]}>{children}</Frame>;
}
