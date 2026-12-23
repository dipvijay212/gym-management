import { SetPasswordForm } from "@/features/auth/components";
import { param } from "@/lib/list";

export default async function Page({ searchParams }: PageProps<"/accept-invite">) {
  return <SetPasswordForm titleKey="inviteTitle" token={param(await searchParams, "token")} />;
}
