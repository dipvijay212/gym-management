import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/list-parts";
import { ChangePhoto, EditMemberForm } from "@/features/members/components";
import { getMemberRecord } from "@/features/members/service";
import { readPage } from "@/lib/session";
import { id as uuid } from "@/lib/validation";

export default async function EditMemberPage({ params }: PageProps<"/members/[id]/edit">) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const { member: m, today } = await readPage("members.edit", async (ctx) => ({ member: await getMemberRecord(ctx, id), today: ctx.today }));
  if (!m) notFound();
  const t = await getTranslations("members");
  const member = {
    id: m.id, name: m.name, phone: m.phone, email: m.email, gender: m.gender, dateOfBirth: m.dateOfBirth, address: m.address,
    emergencyName: m.emergencyName, emergencyPhone: m.emergencyPhone, joinedOn: m.joinedOn, notes: m.notes,
  };
  return <div className="mx-auto grid max-w-2xl gap-4"><PageHeader title={t("editTitle")} /><ChangePhoto memberId={id} /><EditMemberForm member={member} today={today} /></div>;
}
