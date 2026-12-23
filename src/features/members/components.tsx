"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import { PhotoInput } from "@/components/shared/photo-input";
import { Button } from "@/components/ui/button";
import type { members } from "@/db/schema";
import { SaleFields, type SalePlan } from "@/features/memberships/sale-fields";
import { newId } from "@/lib/client-id";
import type { ErrorKey, Result } from "@/lib/errors";
import { archiveMemberAction, createMemberAction, updateMemberAction, uploadMemberPhotoAction } from "./actions";

type Member = Pick<typeof members.$inferSelect, "id" | "name" | "phone" | "email" | "gender" | "dateOfBirth" | "address" | "emergencyName" | "emergencyPhone" | "joinedOn" | "notes">;
const MEMBER_KEYS = ["name", "phone", "email", "gender", "dateOfBirth", "address", "emergencyName", "emergencyPhone", "joinedOn", "notes"];
const SALE_KEYS = ["planId", "startDate", "joiningFeePaise", "discountPaise", "paidPaise", "method", "referenceNo", "dueDate"];
const pick = (v: Record<string, string>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, v[k]]));

async function sendPhoto(memberId: string, file: File): Promise<Result<null>> {
  const form = new FormData();
  form.set("memberId", memberId);
  form.set("photo", file);
  return uploadMemberPhotoAction(form).catch(() => ({ ok: false, error: "unexpected" as ErrorKey }));
}

function DetailFields({ member, today, open }: { member?: Member; today: string; open?: boolean }) {
  const t = useTranslations("members");
  const c = useTranslations("common");
  return (
    <details open={open} className="rounded-xl border bg-card">
      <summary className="flex min-h-12 cursor-pointer items-center px-4 font-medium">{t("more")}</summary>
      <div className="grid gap-4 p-4 pt-1 md:grid-cols-2">
        <Field name="joinedOn" type="date" label={t("joinedOn")} defaultValue={member?.joinedOn ?? today} />
        <Field as="select" name="gender" label={t("gender")} optional defaultValue={member?.gender ?? ""}>
          <option value="">{c("choose")}</option>
          {(["female", "male", "other"] as const).map((g) => <option key={g} value={g}>{t(g)}</option>)}
        </Field>
        <Field name="dateOfBirth" type="date" max={today} label={t("dob")} optional defaultValue={member?.dateOfBirth ?? ""} />
        <Field name="email" type="email" label={t("email")} optional defaultValue={member?.email ?? ""} />
        <Field name="address" label={t("address")} optional defaultValue={member?.address ?? ""} className="md:col-span-2" />
        <Field name="emergencyName" label={t("emergencyName")} optional defaultValue={member?.emergencyName ?? ""} />
        <Field name="emergencyPhone" type="tel" label={t("emergencyPhone")} optional defaultValue={member?.emergencyPhone ?? ""} />
        <Field as="textarea" name="notes" label={t("notes")} optional defaultValue={member?.notes ?? ""} className="md:col-span-2" />
      </div>
    </details>
  );
}

export function NewMemberForm({ plans, today, canAddPlan }: { plans: SalePlan[]; today: string; canAddPlan: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [key] = useState(newId);
  const [photo, setPhoto] = useState<File | null>(null);
  const [withPlan, setWithPlan] = useState(plans.length > 0);
  return (
    <ActionForm action={createMemberAction} success={t("members.added")}
      build={(v) => ({ member: pick(v, MEMBER_KEYS), sale: withPlan ? { ...pick(v, SALE_KEYS), idempotencyKey: key } : null })}
      onDone={async ({ memberId, paymentId }) => {
        if (photo) {
          const result = await sendPhoto(memberId, photo);
          if (!result.ok) toast.error(t("members.photoFailed", { reason: t(`errors.${result.error}`) }));
        }
        router.push(paymentId ? `/payments/${paymentId}` : `/members/${memberId}`);
      }}>
      <PhotoInput label={t("members.takePhoto")} onPick={setPhoto} />
      <div className="grid gap-4 md:grid-cols-2">
        <Field name="name" label={t("members.name")} autoComplete="off" autoFocus />
        <Field name="phone" type="tel" inputMode="tel" label={t("members.phone")} autoComplete="off" />
      </div>
      <DetailFields today={today} />
      {plans.length > 0 ? (
        <>
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input type="checkbox" checked={withPlan} onChange={(e) => setWithPlan(e.target.checked)} className="size-5 accent-primary" />
            {t("members.withPlan")}
          </label>
          {withPlan && <SaleFields plans={plans} startDate={today} today={today} firstSale />}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("sale.noPlans")} {canAddPlan && <Link className="font-medium text-primary" href="/plans">{t("sale.addPlan")}</Link>}</p>
      )}
      <SubmitButton size="lg" className="h-12">{t("members.add")}</SubmitButton>
    </ActionForm>
  );
}

export function EditMemberForm({ member, today }: { member: Member; today: string }) {
  const t = useTranslations();
  return (
    <ActionForm action={updateMemberAction} success={t("common.saved")} redirectTo={`/members/${member.id}`} build={(v) => ({ ...pick(v, MEMBER_KEYS), id: member.id })}>
      <div className="grid gap-4 md:grid-cols-2">
        <Field name="name" label={t("members.name")} defaultValue={member.name} />
        <Field name="phone" type="tel" label={t("members.phone")} defaultValue={member.phone} />
      </div>
      <DetailFields member={member} today={today} open />
      <SubmitButton>{t("common.save")}</SubmitButton>
    </ActionForm>
  );
}

export function ChangePhoto({ memberId }: { memberId: string }) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <PhotoInput label={pending ? t("common.saving") : t("members.changePhoto")} onPick={(file) => start(async () => {
      const result = await sendPhoto(memberId, file);
      if (!result.ok) return void toast.error(t(`errors.${result.error}`));
      toast.success(t("common.saved"));
      router.refresh();
    })} />
  );
}

export function ArchiveMember({ id }: { id: string }) {
  const t = useTranslations("members");
  return (
    <FormDialog trigger={t("archive")} title={t("archive")} description={t("archiveHint")} variant="ghost" className="text-destructive">
      {(close) => (
        <ActionForm action={archiveMemberAction} success={t("archivedDone")} build={() => ({ id })} onDone={close}>
          <SubmitButton variant="destructive">{t("archive")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function PrintButton({ children }: { children: ReactNode }) {
  return <Button type="button" variant="outline" className="no-print" onClick={() => window.print()}>{children}</Button>;
}
