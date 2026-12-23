import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { adminDb } from "@/db/client";
import { gymUsers } from "@/db/schema";
import { SetupWizard } from "@/features/settings/setup-wizard";
import { getUser } from "@/lib/session";

export default async function SetupPage() {
  const user = await getUser();
  if (!user) redirect("/login");
  if (user.isSuperAdmin) redirect("/admin");
  const [existing] = await adminDb().select({ id: gymUsers.id }).from(gymUsers).where(eq(gymUsers.userId, user.id));
  if (existing) redirect("/dashboard");
  const t = await getTranslations("setup");
  return <main className="mx-auto grid max-w-lg gap-6 px-4 py-8"><h1 className="text-2xl font-semibold">{t("title")}</h1><SetupWizard /></main>;
}
