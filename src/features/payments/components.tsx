"use client";
import { useTranslations } from "next-intl";
import { useState, type ComponentProps } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import type { Button } from "@/components/ui/button";
import { newId } from "@/lib/client-id";
import { formatMoney, toRupeeInput } from "@/lib/money";
import { collectPaymentAction, refundPaymentAction, voidPaymentAction } from "./actions";

function MethodField() {
  const t = useTranslations();
  return (
    <Field as="select" name="method" label={t("payments.method")} defaultValue="cash">
      {(["cash", "upi", "card", "bank"] as const).map((k) => <option key={k} value={k}>{t(`methods.${k}`)}</option>)}
    </Field>
  );
}

export function CollectPayment({ membershipId, due, today, short, ...button }: { membershipId: string; due: number; today: string; short?: boolean } & Pick<ComponentProps<typeof Button>, "variant" | "size" | "className">) {
  const t = useTranslations("payments");
  return (
    <FormDialog trigger={short ? t("collectShort") : t("collect")} title={t("collect")} description={t("due", { amount: formatMoney(due) })} {...button}>
      {(close) => <CollectForm membershipId={membershipId} due={due} today={today} close={close} />}
    </FormDialog>
  );
}
function CollectForm({ membershipId, due, today, close }: { membershipId: string; due: number; today: string; close: () => void }) {
  const t = useTranslations();
  const [key] = useState(newId);
  return (
    <ActionForm action={collectPaymentAction} success={t("payments.collected")} onDone={close} build={(v) => ({ ...v, membershipId, idempotencyKey: key })}>
      <div className="grid grid-cols-2 gap-4">
        <Field name="amountPaise" inputMode="decimal" label={t("payments.amount")} defaultValue={toRupeeInput(due)} />
        <MethodField />
      </div>
      <Field name="referenceNo" label={t("sale.reference")} optional />
      <Field name="dueDate" type="date" min={today} label={t("payments.nextDue")} optional />
      <SubmitButton>{t("payments.collect")}</SubmitButton>
    </ActionForm>
  );
}

export function VoidPayment({ paymentId }: { paymentId: string }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={t("payments.void")} title={t("payments.voidTitle")} description={t("payments.voidHint")} variant="destructive">
      {(close) => (
        <ActionForm action={voidPaymentAction} success={t("payments.voidDone")} onDone={close} build={(v) => ({ ...v, paymentId })}>
          <Field name="reason" label={t("common.reason")} />
          <SubmitButton variant="destructive">{t("payments.void")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function RefundPayment({ paymentId, max }: { paymentId: string; max: number }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={t("payments.refund")} title={t("payments.refundTitle")} description={t("payments.refundHint", { amount: formatMoney(max) })}>
      {(close) => <RefundForm paymentId={paymentId} max={max} close={close} />}
    </FormDialog>
  );
}
function RefundForm({ paymentId, max, close }: { paymentId: string; max: number; close: () => void }) {
  const t = useTranslations();
  const [key] = useState(newId);
  return (
    <ActionForm action={refundPaymentAction} success={t("payments.refundDone")} onDone={close} build={(v) => ({ ...v, paymentId, idempotencyKey: key })}>
      <div className="grid grid-cols-2 gap-4">
        <Field name="amountPaise" inputMode="decimal" label={t("payments.amount")} defaultValue={toRupeeInput(max)} />
        <MethodField />
      </div>
      <Field name="referenceNo" label={t("sale.reference")} optional />
      <Field name="reason" label={t("common.reason")} />
      <SubmitButton>{t("payments.refund")}</SubmitButton>
    </ActionForm>
  );
}
