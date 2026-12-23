import { SetPasswordForm } from "@/features/auth/components";
import { param } from "@/lib/list";

export default async function Page({ searchParams }: PageProps<"/reset-password">) {
  return <SetPasswordForm titleKey="resetTitle" token={param(await searchParams, "token")} />;
}
