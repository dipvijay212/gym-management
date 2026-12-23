import { getTranslations } from "next-intl/server";
import { MessagePage } from "@/components/shared/message-page";
import { SignOutButton } from "@/features/auth/components";

export default async function NoAccess() {
  const t = await getTranslations("access");
  return <MessagePage title={t("noAccessTitle")} body={t("noAccessBody")}><SignOutButton home /></MessagePage>;
}
