"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { createContext, useContext, useId, useState, useTransition, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ErrorKey, Result } from "@/lib/errors";
import { cn } from "@/lib/utils";

const FormState = createContext<{ errors: Record<string, ErrorKey>; pending: boolean }>({ errors: {}, pending: false });

export type FormValues = Record<string, string>;

/** Submits to a server action, shows field errors, and keeps what was typed when something is wrong. */
export function ActionForm<T>({
  action, build, onDone, redirectTo, success, className, children,
}: {
  action: (input: unknown) => Promise<Result<T>>;
  build?: (values: FormValues, form: HTMLFormElement) => unknown;
  /** Return "leaving" when the browser is already loading another page. */
  onDone?: (data: T, form: HTMLFormElement) => void | "leaving" | Promise<void | "leaving">;
  redirectTo?: string;
  success?: string;
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations("errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, ErrorKey>>({});
  const [formError, setFormError] = useState<ErrorKey | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (pending) return;
    const form = event.currentTarget;
    const values = Object.fromEntries([...new FormData(form)].filter((e): e is [string, string] => typeof e[1] === "string"));
    start(async () => {
      let result: Result<T>;
      try {
        result = await action(build ? build(values, form) : values);
      } catch {
        result = { ok: false, error: "unexpected" };
      }
      if (!result.ok) {
        // Nested names such as "member.phone" match a field called "phone".
        const fields = Object.fromEntries(Object.entries(result.fields ?? {}).map(([k, v]) => [k.split(".").pop()!, v]));
        setErrors(fields);
        setFormError(result.error);
        requestAnimationFrame(() => {
          const bad = form.querySelector<HTMLElement>("[aria-invalid=true]");
          bad?.closest("details")?.setAttribute("open", "");
          bad?.focus();
        });
        return;
      }
      setErrors({});
      setFormError(null);
      if (success) toast.success(success);
      if ((await onDone?.(result.data, form)) === "leaving") return;
      if (redirectTo) router.push(redirectTo);
      router.refresh();
    });
  }

  return (
    <FormState.Provider value={{ errors, pending }}>
      <form onSubmit={onSubmit} noValidate className={cn("grid gap-4", className)}>
        {children}
        {formError && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{t(formError)}</p>}
      </form>
    </FormState.Provider>
  );
}

export function SubmitButton({ children, className, ...props }: ComponentProps<typeof Button>) {
  const t = useTranslations("common");
  const { pending } = useContext(FormState);
  return (
    <Button type="submit" disabled={pending} className={className} {...props}>
      {pending ? t("saving") : children}
    </Button>
  );
}

type FieldProps = {
  name: string;
  label: string;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
} & (
  | ({ as?: "input" } & Omit<ComponentProps<"input">, "name" | "className">)
  | ({ as: "textarea" } & Omit<ComponentProps<"textarea">, "name" | "className">)
  | ({ as: "select" } & Omit<ComponentProps<"select">, "name" | "className" | "size">)
);

export function Field({ name, label, hint, optional, className, as = "input", ...props }: FieldProps) {
  const t = useTranslations();
  const error = useContext(FormState).errors[name];
  const id = useId();
  const shared = { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": error || hint ? `${id}-help` : undefined };
  return (
    <div className={cn("grid content-start gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {optional && <span className="font-normal text-muted-foreground">({t("common.optional")})</span>}
      </Label>
      {as === "textarea" ? (
        <Textarea {...shared} {...(props as ComponentProps<"textarea">)} />
      ) : as === "select" ? (
        <NativeSelect {...shared} {...(props as Omit<ComponentProps<"select">, "size">)} />
      ) : (
        <Input {...shared} {...(props as ComponentProps<"input">)} />
      )}
      {(error || hint) && (
        <p id={`${id}-help`} className={cn("text-sm", error ? "text-destructive" : "text-muted-foreground")}>
          {error ? t(`errors.${error}`) : hint}
        </p>
      )}
    </div>
  );
}

export function CheckField({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm font-medium md:min-h-9">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-5 accent-primary" />
      {label}
    </label>
  );
}
