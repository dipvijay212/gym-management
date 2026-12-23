import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/list-parts";
import { SettingsForm } from "@/features/settings/components";
import { readPage } from "@/lib/session";

export default async function SettingsPage() {
  const t = await getTranslations("settings");
  const gym = await readPage("settings.manage", async (ctx) => ctx.gym);
  return <div className="mx-auto max-w-2xl"><PageHeader title={t("title")} /><SettingsForm gym={gym} /></div>;
}
