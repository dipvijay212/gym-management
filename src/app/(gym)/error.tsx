"use client";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { MessagePage } from "@/components/shared/message-page";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("common");
  useEffect(() => console.error(error), [error]);
  return <MessagePage title={t("errorTitle")} body={t("errorBody")}><Button onClick={() => retry()}>{t("tryAgain")}</Button></MessagePage>;
}
