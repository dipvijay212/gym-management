"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { ActionForm, CheckField, Field, SubmitButton } from "@/components/shared/action-form";
import { PhotoInput } from "@/components/shared/photo-input";
import type { gyms } from "@/db/schema";
import { updateSettingsAction, uploadLogoAction } from "./actions";

type Gym = typeof gyms.$inferSelect;

export function GymFields({ gym }: { gym?: Partial<Gym> }) {
  const t = useTranslations("gym");
  return (
    <div className="grid grid-cols-2 gap-4">
      <Field name="name" label={t("name")} defaultValue={gym?.name} className="col-span-2" />
      <Field name="phone" type="tel" label={t("phone")} defaultValue={gym?.phone} className="col-span-2" />
      <Field name="address" label={t("address")} defaultValue={gym?.address} className="col-span-2" />
      <Field name="city" label={t("city")} defaultValue={gym?.city} />
      <Field name="pincode" inputMode="numeric" label={t("pincode")} defaultValue={gym?.pincode} />
      <Field name="state" label={t("state")} defaultValue={gym?.state} className="col-span-2" />
    </div>
  );
}

export function SettingsForm({ gym }: { gym: Gym }) {
  const t = useTranslations();
  const router = useRouter();
  const [uploading, start] = useTransition();
  const section = "grid gap-4 rounded-xl border bg-card p-4";
  return (
    <div className="grid gap-4">
      <section className={section}>
        <h2 className="font-semibold">{t("gym.logo")}</h2>
        <PhotoInput label={uploading ? t("common.saving") : t("settings.changeLogo")} onPick={(file) => start(async () => {
          const form = new FormData();
          form.set("photo", file);
          const result = await uploadLogoAction(form).catch(() => ({ ok: false, error: "unexpected" }) as const);
          if (!result.ok) return void toast.error(t(`errors.${result.error}`));
          toast.success(t("common.saved"));
          router.refresh();
        })} />
        <p className="text-sm text-muted-foreground">{t("setup.logoHint")}</p>
      </section>
      <ActionForm action={updateSettingsAction} success={t("common.saved")}>
        <section className={section}><h2 className="font-semibold">{t("settings.details")}</h2><GymFields gym={gym} /></section>
        <section className={section}>
          <h2 className="font-semibold">{t("settings.gst")}</h2>
          <CheckField name="gstEnabled" label={t("settings.gstEnabled")} defaultChecked={gym.gstEnabled} />
          <div className="grid gap-4 md:grid-cols-2">
            <Field name="gstin" label={t("gym.gstin")} optional defaultValue={gym.gstin ?? ""} autoCapitalize="characters" />
            <Field name="gstRatePercent" type="number" step="0.01" min={0} max={28} label={t("settings.gstRate")} hint={t("settings.gstRateHint")} defaultValue={gym.gstRateBp / 100} />
          </div>
        </section>
        <section className={section}>
          <h2 className="font-semibold">{t("settings.checkin")}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <Field name="memberCodePrefix" label={t("settings.prefix")} hint={t("settings.prefixHint")} defaultValue={gym.memberCodePrefix} autoCapitalize="characters" />
            <Field name="duplicateCheckinMinutes" type="number" min={0} max={1440} label={t("settings.duplicate")} hint={t("settings.duplicateHint")} defaultValue={gym.duplicateCheckinMinutes} />
          </div>
          <CheckField name="staffCanOverride" label={t("settings.staffOverride")} defaultChecked={gym.staffCanOverride} />
        </section>
        <SubmitButton>{t("common.save")}</SubmitButton>
      </ActionForm>
    </div>
  );
}
