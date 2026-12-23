"use client";
import { useTranslations } from "next-intl";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import { addFollowUpAction } from "./actions";

export function AddFollowUp({ memberId, name, today }: { memberId: string; name: string; today: string }) {
  const t = useTranslations("renewals");
  return (
    <FormDialog trigger={t("addNote")} title={`${t("followUp")}: ${name}`} size="sm" variant="ghost">
      {(close) => (
        <ActionForm action={addFollowUpAction} success={t("noteSaved")} onDone={close} build={(v) => ({ ...v, memberId })}>
          <Field as="textarea" name="note" label={t("note")} />
          <Field name="nextFollowUpOn" type="date" min={today} label={t("nextDate")} optional />
          <SubmitButton>{t("addNote")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}
