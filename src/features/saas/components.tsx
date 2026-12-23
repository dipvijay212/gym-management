"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { ActionForm, CheckField, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import { formatDate } from "@/lib/dates";
import { formatMoney, toRupeeInput } from "@/lib/money";
import { recordGymPaymentAction, saveSaasPlanAction, suspendGymAction, voidGymPaymentAction } from "./actions";

export interface SaasPlan { id: string; name: string; memberLimit: number | null; pricePaise: number; durationMonths: number; isActive: boolean }

export function SaasPlanDialog({ plan }: { plan?: SaasPlan }) {
  const t = useTranslations();
  const title = plan ? t("admin.editPlan") : t("admin.addPlan");
  return (
    <FormDialog trigger={plan ? t("common.edit") : title} title={title} variant={plan ? "outline" : "default"} size={plan ? "sm" : "default"}>
      {(close) => (
        <ActionForm action={saveSaasPlanAction} success={t("common.saved")} onDone={close} build={(v) => ({ ...v, id: plan?.id ?? null, isActive: v.isActive === "on" })}>
          <Field name="name" label={t("admin.planName")} defaultValue={plan?.name} />
          <div className="grid grid-cols-2 gap-4">
            <Field name="pricePaise" inputMode="decimal" label={t("admin.price")} defaultValue={plan && toRupeeInput(plan.pricePaise)} />
            <Field name="durationMonths" type="number" min={1} label={t("admin.months")} defaultValue={plan?.durationMonths ?? 1} />
          </div>
          <Field name="memberLimit" type="number" min={1} label={t("admin.limit")} hint={t("admin.limitHint")} defaultValue={plan?.memberLimit ?? ""} />
          <CheckField name="isActive" label={t("common.active")} defaultChecked={plan?.isActive ?? true} />
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function RecordPayment({ gymId, plans, today }: { gymId: string; plans: SaasPlan[]; today: string }) {
  const t = useTranslations("admin");
  return (
    <FormDialog trigger={t("recordPayment")} title={t("recordPayment")} description={t("recordHint")} variant="default">
      {(close) => <RecordForm gymId={gymId} plans={plans} today={today} close={close} />}
    </FormDialog>
  );
}
function RecordForm({ gymId, plans, today, close }: { gymId: string; plans: SaasPlan[]; today: string; close: () => void }) {
  const t = useTranslations();
  const [amount, setAmount] = useState(toRupeeInput(plans[0].pricePaise));
  return (
    <ActionForm action={recordGymPaymentAction} build={(v) => ({ ...v, gymId })} onDone={({ endsOn }) => { toast.success(t("admin.recorded", { date: formatDate(endsOn) })); close(); }}>
      <Field as="select" name="saasPlanId" label={t("admin.plan")} onChange={(e) => setAmount(toRupeeInput(plans.find((p) => p.id === e.target.value)!.pricePaise))}>
        {plans.map((p) => <option key={p.id} value={p.id}>{`${p.name} – ${formatMoney(p.pricePaise)}`}</option>)}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field name="amountPaise" inputMode="decimal" label={t("admin.amount")} value={amount} onChange={(e) => setAmount(e.target.value)} />
        <Field as="select" name="method" label={t("payments.method")} defaultValue="upi">
          {(["cash", "upi", "card", "bank"] as const).map((k) => <option key={k} value={k}>{t(`methods.${k}`)}</option>)}
        </Field>
      </div>
      <Field name="referenceNo" label={t("sale.reference")} optional />
      <Field name="paidOn" type="date" max={today} label={t("admin.paidOn")} defaultValue={today} />
      <SubmitButton>{t("admin.recordPayment")}</SubmitButton>
    </ActionForm>
  );
}

export function VoidSubscription({ gymId, subscriptionId }: { gymId: string; subscriptionId: string }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={t("admin.voidPayment")} title={t("admin.voidPayment")} description={t("admin.voidHint")} variant="ghost" size="sm" className="text-destructive">
      {(close) => (
        <ActionForm action={voidGymPaymentAction} success={t("payments.voidDone")} onDone={close} build={(v) => ({ ...v, gymId, subscriptionId })}>
          <Field name="reason" label={t("common.reason")} />
          <SubmitButton variant="destructive">{t("admin.voidPayment")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}

export function SuspendGym({ gymId }: { gymId: string }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={t("admin.suspend")} title={t("admin.suspend")} description={t("admin.suspendHint")} variant="destructive">
      {(close) => (
        <ActionForm action={suspendGymAction} success={t("admin.suspended")} onDone={close} build={(v) => ({ ...v, gymId })}>
          <Field name="reason" label={t("common.reason")} />
          <SubmitButton variant="destructive">{t("admin.suspend")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}
