"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Field } from "@/components/shared/action-form";
import type { Plan } from "@/features/plans/service";
import { addDays, formatDate, isValidDate, membershipEndDate } from "@/lib/dates";
import { formatMoney, parseRupees, toRupeeInput } from "@/lib/money";

export type SalePlan = Pick<Plan, "id" | "name" | "durationValue" | "durationUnit" | "pricePaise" | "joiningFeePaise">;
const DEFAULT_DUE_DAYS = 7;

/** Plan, dates and payment. Totals update as you type; the server works them out again when saving. */
export function SaleFields({ plans, startDate, today, firstSale }: { plans: SalePlan[]; startDate: string; today: string; firstSale: boolean }) {
  const t = useTranslations("sale");
  const m = useTranslations("methods");
  const [plan, setPlan] = useState(plans[0]);
  const [start, setStart] = useState(startDate);
  const [fee, setFee] = useState(firstSale ? toRupeeInput(plans[0].joiningFeePaise) : "0");
  const [discount, setDiscount] = useState("");
  const [paid, setPaid] = useState<string | null>(null); // null = pay in full

  const total = Math.max(0, plan.pricePaise + (parseRupees(fee || "0") ?? 0) - (parseRupees(discount || "0") ?? 0));
  const paidText = paid ?? toRupeeInput(total);
  const balance = total - (parseRupees(paidText || "0") ?? 0);

  return (
    <div className="grid grid-cols-2 gap-4">
      <Field as="select" name="planId" label={t("plan")} className="col-span-2" value={plan.id}
        onChange={(e) => {
          const next = plans.find((p) => p.id === e.target.value)!;
          setPlan(next);
          if (firstSale) setFee(toRupeeInput(next.joiningFeePaise));
        }}>
        {plans.map((p) => <option key={p.id} value={p.id}>{`${p.name} – ${formatMoney(p.pricePaise)}`}</option>)}
      </Field>
      <Field name="startDate" type="date" label={t("start")} className="col-span-2" value={start} onChange={(e) => setStart(e.target.value)}
        hint={isValidDate(start) ? t("end", { date: formatDate(membershipEndDate(start, plan.durationValue, plan.durationUnit)) }) : undefined} />
      <Field name="joiningFeePaise" inputMode="decimal" label={t("joiningFee")} value={fee} onChange={(e) => setFee(e.target.value)} />
      <Field name="discountPaise" inputMode="decimal" label={t("discount")} placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} />
      <div className="col-span-2 flex items-baseline justify-between rounded-lg bg-secondary px-3 py-2.5">
        <span className="font-medium">{t("total")}</span>
        <output className="text-xl font-semibold tabular-nums">{formatMoney(total)}</output>
      </div>
      <Field name="paidPaise" inputMode="decimal" label={t("paid")} value={paidText} onChange={(e) => setPaid(e.target.value)} />
      <Field as="select" name="method" label={t("method")} defaultValue="cash">
        {(["cash", "upi", "card", "bank"] as const).map((k) => <option key={k} value={k}>{m(k)}</option>)}
      </Field>
      <Field name="referenceNo" label={t("reference")} optional className="col-span-2" />
      {balance > 0 && (
        <Field name="dueDate" type="date" min={today} label={t("dueDate")} defaultValue={addDays(today, DEFAULT_DUE_DAYS)} className="col-span-2"
          hint={`${t("balance")}: ${formatMoney(balance)}`} />
      )}
    </div>
  );
}
