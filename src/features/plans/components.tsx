"use client";
import { useTranslations } from "next-intl";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { FormDialog } from "@/components/shared/form-dialog";
import { toRupeeInput } from "@/lib/money";
import { createPlanAction, updatePlanAction } from "./actions";
import type { Plan } from "./service";

type EditablePlan = Omit<Plan, "gymId" | "createdAt">;

export function PlanFields({ plan }: { plan?: EditablePlan }) {
  const t = useTranslations();
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field name="name" label={t("plans.name")} defaultValue={plan?.name} className="col-span-2" />
      <Field name="durationValue" type="number" min={1} inputMode="numeric" label={t("plans.duration")} defaultValue={plan?.durationValue ?? 1} />
      <Field as="select" name="durationUnit" label={t("plans.unit")} defaultValue={plan?.durationUnit ?? "month"}>
        <option value="month">{t("duration.months")}</option>
        <option value="day">{t("duration.days")}</option>
      </Field>
      <Field name="pricePaise" inputMode="decimal" label={t("plans.price")} defaultValue={plan && toRupeeInput(plan.pricePaise)} hint={t("plans.priceHint")} />
      <Field name="joiningFeePaise" inputMode="decimal" label={t("plans.joiningFee")} optional defaultValue={plan && toRupeeInput(plan.joiningFeePaise)} />
    </div>
  );
}

export function PlanDialog({ plan }: { plan?: EditablePlan }) {
  const t = useTranslations();
  return (
    <FormDialog trigger={plan ? t("common.edit") : t("plans.add")} title={plan ? t("plans.editTitle") : t("plans.add")} description={plan && t("plans.editNote")}
      variant={plan ? "outline" : "default"} size={plan ? "sm" : "default"}>
      {(close) => (
        <ActionForm<{ id: string }> action={plan ? updatePlanAction : createPlanAction} success={t("common.saved")} onDone={close} build={(v) => (plan ? { ...v, id: plan.id } : v)}>
          <PlanFields plan={plan} />
          <SubmitButton>{t("common.save")}</SubmitButton>
        </ActionForm>
      )}
    </FormDialog>
  );
}
