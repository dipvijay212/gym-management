"use client";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { PhotoInput } from "@/components/shared/photo-input";
import { Button } from "@/components/ui/button";
import { PlanFields } from "@/features/plans/components";
import { setupGymAction } from "@/features/saas/actions";
import { cn } from "@/lib/utils";
import { uploadLogoAction } from "./actions";
import { GymFields } from "./components";

const GYM_KEYS = ["name", "address", "city", "state", "pincode", "phone", "gstin"];
const STEP_OF: Record<string, number> = { name: 0, address: 0, city: 0, state: 0, pincode: 0, phone: 0, gstin: 1 };

export function SetupWizard() {
  const t = useTranslations();
  const [step, setStep] = useState(0);
  const [logo, setLogo] = useState<File | null>(null);
  const top = useRef<HTMLDivElement>(null);
  const titles = [t("setup.details"), t("setup.logo"), t("setup.plan")];
  const go = (n: number) => { setStep(n); top.current?.scrollIntoView(); };
  return (
    <div ref={top} className="grid gap-4">
      <div>
        <p className="text-sm text-muted-foreground">{t("setup.step", { step: step + 1 })}</p>
        <h2 className="text-lg font-semibold">{titles[step]}</h2>
      </div>
      <ActionForm
        // Both the gym and the plan have a "name", so the plan's fields are read from their own part of the form.
        build={(v, form) => {
          const read = (part: string) => Object.fromEntries([...form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[data-part=${part}] [name]`)].map((el) => [el.name, el.value]));
          const gym = { ...read("gym"), gstin: v.gstin };
          return { gym: Object.fromEntries(GYM_KEYS.map((k) => [k, gym[k as keyof typeof gym]])), plan: read("plan") };
        }}
        action={async (input) => {
          const result = await setupGymAction(input);
          if (!result.ok) {
            const bad = Object.keys(result.fields ?? {}).find((k) => k.startsWith("gym."));
            if (bad) go(STEP_OF[bad.slice(4)] ?? 0);
          }
          return result;
        }}
        onDone={async () => {
          if (logo) {
            const form = new FormData();
            form.set("photo", logo);
            const saved = await uploadLogoAction(form).catch(() => null);
            if (!saved?.ok) {
              toast.error(t("setup.logoFailed"));
              await new Promise((r) => setTimeout(r, 2500));
            }
          }
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination
          window.location.assign("/dashboard");
          return "leaving" as const;
        }}
      >
        <div data-part="gym" className={cn(step !== 0 && "hidden")}><GymFields /></div>
        <div className={cn("grid gap-4", step !== 1 && "hidden")}>
          <PhotoInput label={t("gym.logo")} onPick={setLogo} />
          <p className="text-sm text-muted-foreground">{t("setup.logoHint")}</p>
          <Field name="gstin" label={t("gym.gstin")} optional autoCapitalize="characters" />
        </div>
        <div data-part="plan" className={cn("grid gap-4", step !== 2 && "hidden")}>
          <PlanFields />
          <p className="text-sm text-muted-foreground">{t("setup.planHint")}</p>
        </div>
        <div className="flex gap-2">
          {step > 0 && <Button type="button" variant="outline" onClick={() => go(step - 1)}>{t("common.back")}</Button>}
          {step < 2 ? <Button key="next" type="button" className="flex-1" onClick={() => go(step + 1)}>{t("common.next")}</Button> : <SubmitButton key="save" className="flex-1">{t("setup.finish")}</SubmitButton>}
        </div>
      </ActionForm>
    </div>
  );
}
