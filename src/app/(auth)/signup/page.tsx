import { redirect } from "next/navigation";
import { SignupForm } from "@/features/auth/components";
import { getUser } from "@/lib/session";

export default async function Page() {
  if (await getUser()) redirect("/dashboard");
  return <SignupForm />;
}
