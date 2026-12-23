"use client";
import { SearchIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Form from "next/form";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

interface Props {
  action: string;
  q: string;
  searchLabel: string;
  selects?: { name: string; label: string; value: string; options: { value: string; label: string }[] }[];
  dates?: { name: string; label: string; value: string }[];
  hidden?: Record<string, string>;
}

/** Search and filters live in the URL, so lists can be linked to, refreshed and shared. */
export function ListToolbar({ action, q, searchLabel, selects = [], dates = [], hidden = {} }: Props) {
  const t = useTranslations("common");
  const ref = useRef<HTMLFormElement>(null);
  const submit = () => ref.current?.requestSubmit();
  // The key resets the inputs when the URL changes, for example after "Clear filters".
  const key = JSON.stringify([q, selects.map((s) => s.value), dates.map((d) => d.value), hidden]);
  return (
    <Form key={key} ref={ref} action={action} className="mb-4 grid gap-2 md:flex md:flex-wrap md:items-end" role="search">
      {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <div className="flex gap-2 md:w-80">
        <Input type="search" name="q" defaultValue={q} placeholder={searchLabel} aria-label={searchLabel} />
        <Button type="submit" variant="secondary" size="icon" aria-label={t("search")}><SearchIcon /></Button>
      </div>
      {(selects.length > 0 || dates.length > 0) && (
        <div className="grid grid-cols-2 gap-2 md:flex md:items-end">
          {selects.map((s) => (
            <label key={s.name} className="grid gap-1 text-xs text-muted-foreground">
              {s.label}
              <NativeSelect name={s.name} defaultValue={s.value} onChange={submit} className="text-foreground md:w-44">
                <option value="">{t("all")}</option>
                {s.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </NativeSelect>
            </label>
          ))}
          {dates.map((d) => (
            <label key={d.name} className="grid gap-1 text-xs text-muted-foreground">
              {d.label}
              <Input type="date" name={d.name} defaultValue={d.value} onBlur={(e) => e.target.value !== d.value && submit()} 
                // Safari shows today's date in an empty field; fade it so it does not look like an active filter.
                className={cn("text-foreground focus:opacity-100 md:w-40", !d.value && "opacity-40")} />
            </label>
          ))}
        </div>
      )}
    </Form>
  );
}
