"use client";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import { createStaffAction, setStaffActiveAction, updateStaffAction } from "./actions";

export function AddStaff() {
  const t = useTranslations("staff");
  return (
    <FormDialog trigger={t("add")} title={t("add")} description={t("addHint")} variant="default">
      {(close) => (
        <ActionForm action={createStaffAction} onDone={({ emailed }) => { if (emailed) toast.success(t("invited")); else toast.error(t("inviteFailed")); close(); }}>
          <Field name="name" label={t("name")} />
          <Field name="email" type="email" label={t("email")} />
          <Field name="phone" type="tel" label={t("phone")} optional />
          <SubmitButton>{t("add")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function EditStaff({ staff }: { staff: { id: string; name: string; phone: string | null } }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={t("common.edit")} title={t("staff.editTitle")} size="sm">
      {(close) => (
        <ActionForm action={updateStaffAction} success={t("common.saved")} onDone={close} build={(v) => ({ ...v, id: staff.id })}>
          <Field name="name" label={t("staff.name")} defaultValue={staff.name} />
          <Field name="phone" type="tel" label={t("staff.phone")} optional defaultValue={staff.phone ?? ""} />
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function DeactivateStaff({ id }: { id: string }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={t("common.deactivate")} title={t("common.deactivate")} description={t("staff.deactivateHint")} size="sm" variant="ghost" className="text-destructive">
      {(close) => (
        <ActionForm action={setStaffActiveAction} success={t("common.saved")} onDone={close} build={() => ({ id, isActive: false })}>
          <SubmitButton variant="destructive">{t("common.deactivate")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}
