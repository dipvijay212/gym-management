import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/list-parts";
import { CheckIn } from "@/features/attendance/check-in";
import { readPage } from "@/lib/session";

export default async function CheckInPage() {
  await readPage("attendance.checkin", async () => null);
  const t = await getTranslations("checkin");
  return <><PageHeader title={t("title")} /><CheckIn /></>;
}
