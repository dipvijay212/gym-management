import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/list-parts";
import { NewMemberForm } from "@/features/members/components";
import { listActivePlans } from "@/features/plans/service";
import { can } from "@/lib/permissions";
import { readPage } from "@/lib/session";

export default async function NewMemberPage() {
  const t = await getTranslations("members");
  const data = await readPage("members.edit", async (ctx) => ({ plans: await listActivePlans(ctx), today: ctx.today, canAddPlan: can(ctx.actor.role, "plans.manage") }));
  return <div className="mx-auto max-w-2xl"><PageHeader title={t("addTitle")} /><NewMemberForm {...data} /></div>;
}
