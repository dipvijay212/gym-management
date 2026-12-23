import { getTranslations } from "next-intl/server";
import { MessagePage } from "@/components/shared/message-page";
import { SignOutButton } from "@/features/auth/components";

export default async function Suspended() {
  const t = await getTranslations("access");
  return <MessagePage title={t("suspendedTitle")} body={t("suspendedBody")}><SignOutButton /></MessagePage>;
}
