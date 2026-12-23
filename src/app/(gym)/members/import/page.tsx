import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/list-parts";
import { ImportWizard } from "@/features/import/wizard";
import { readPage } from "@/lib/session";

export default async function ImportPage() {
  const t = await getTranslations("import");
  await readPage("members.import", async () => null);
  return <div className="mx-auto max-w-3xl"><PageHeader title={t("title")} /><ImportWizard /></div>;
}
