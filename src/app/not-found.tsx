import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { MessagePage } from "@/components/shared/message-page";
import { Button } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("common");
  return <MessagePage title={t("notFoundTitle")} body={t("notFoundBody")}><Button asChild><Link href="/">{t("goHome")}</Link></Button></MessagePage>;
}
