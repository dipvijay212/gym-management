"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import { newId } from "@/lib/client-id";
import { cancelMembershipAction, renewMembershipAction } from "./actions";
import { SaleFields, type SalePlan } from "./sale-fields";

export function RenewForm(props: { memberId: string; plans: SalePlan[]; startDate: string; today: string; firstSale: boolean }) {
  const t = useTranslations("sale");
  const router = useRouter();
  const [key] = useState(newId);
  return (
    <ActionForm action={renewMembershipAction} success={t("done")} build={(v) => ({ ...v, memberId: props.memberId, idempotencyKey: key })}
      onDone={({ paymentId }) => router.push(paymentId ? `/payments/${paymentId}` : `/members/${props.memberId}`)}>
      <SaleFields {...props} />
      <SubmitButton>{props.firstSale ? t("sell") : t("renew")}</SubmitButton>
    </ActionForm>
  );
}

export function CancelMembership({ membershipId }: { membershipId: string }) {
  const t = useTranslations("sale");
  const c = useTranslations("common");
  return (
    <FormDialog trigger={t("cancel")} title={t("cancel")} description={t("cancelHint")} variant="ghost" size="sm" className="text-destructive">
      {(close) => (
        <ActionForm action={cancelMembershipAction} success={t("cancelled")} onDone={close} build={(v) => ({ ...v, membershipId })}>
          <Field name="reason" label={c("reason")} />
          <SubmitButton variant="destructive">{t("cancel")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}
