"use client";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { ActionForm, Field, SubmitButton } from "@/components/shared/action-form";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import type { ErrorKey, Result } from "@/lib/errors";

type AuthError = { status: number; code?: string } | null;
function toResult(error: AuthError, fallback: ErrorKey, field?: string): Result<null> {
  if (!error) return { ok: true, data: null };
  let key: ErrorKey = fallback;
  if (error.status === 429) key = "tooManyAttempts";
  else if (error.code === "USER_ALREADY_EXISTS" || error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") key = "emailTaken";
  else if (error.code === "PASSWORD_TOO_SHORT") key = "passwordShort";
  else if (error.code === "INVALID_EMAIL") key = "emailInvalid";
  else if (error.status >= 500) key = "unexpected";
  return { ok: false, error: key, fields: field && key === "passwordShort" ? { [field]: key } : undefined };
}
function missing(values: Record<string, string>, names: string[]): Result<null> | null {
  const fields = Object.fromEntries(names.filter((n) => !values[n]?.trim()).map((n) => [n, "required" as const]));
  return Object.keys(fields).length ? { ok: false, error: "checkFields", fields } : null;
}
// A full page load, so nothing from an earlier login stays in memory.
const go = (path: string) => {
  window.location.assign(path);
  return "leaving" as const;
};

export function LoginForm() {
  const t = useTranslations("auth");
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("loginTitle")}</h1>
      <ActionForm onDone={() => go("/dashboard")} action={async (input) => {
        const v = input as Record<string, string>;
        const bad = missing(v, ["email", "password"]);
        if (bad) return bad;
        const { error } = await authClient.signIn.email({ email: v.email.trim(), password: v.password });
        return toResult(error, "wrongLogin");
      }}>
        <Field name="email" type="email" label={t("email")} autoComplete="email" />
        <Field name="password" type="password" label={t("password")} autoComplete="current-password" />
        <SubmitButton>{t("login")}</SubmitButton>
      </ActionForm>
      <div className="flex justify-between text-sm">
        <Link className="font-medium text-primary" href="/forgot-password">{t("forgot")}</Link>
        <span>{t("noAccount")} <Link className="font-medium text-primary" href="/signup">{t("signup")}</Link></span>
      </div>
    </>
  );
}

export function SignupForm() {
  const t = useTranslations("auth");
  return (
    <>
      <div><h1 className="text-2xl font-semibold">{t("signupTitle")}</h1><p className="text-muted-foreground">{t("signupIntro")}</p></div>
      <ActionForm onDone={() => go("/setup")} action={async (input) => {
        const v = input as Record<string, string>;
        const bad = missing(v, ["name", "email", "password"]);
        if (bad) return bad;
        const { error } = await authClient.signUp.email({ name: v.name.trim().slice(0, 100), email: v.email.trim(), password: v.password });
        return toResult(error, "unexpected", "password");
      }}>
        <Field name="name" label={t("name")} autoComplete="name" />
        <Field name="email" type="email" label={t("email")} autoComplete="email" />
        <Field name="password" type="password" label={t("password")} hint={t("passwordHint")} autoComplete="new-password" />
        <SubmitButton>{t("signup")}</SubmitButton>
      </ActionForm>
      <p className="text-sm">{t("haveAccount")} <Link className="font-medium text-primary" href="/login">{t("login")}</Link></p>
    </>
  );
}

export function ForgotForm() {
  const t = useTranslations("auth");
  const [sent, setSent] = useState(false);
  return (
    <>
      <div><h1 className="text-2xl font-semibold">{t("forgotTitle")}</h1><p className="text-muted-foreground">{t("forgotIntro")}</p></div>
      {sent ? <p role="status" className="rounded-lg bg-secondary p-3 text-sm">{t("linkSent")}</p> : (
        <ActionForm onDone={() => setSent(true)} action={async (input) => {
          const v = input as Record<string, string>;
          const bad = missing(v, ["email"]);
          if (bad) return bad;
          const { error } = await authClient.requestPasswordReset({ email: v.email.trim(), redirectTo: "/reset-password" });
          return toResult(error, "emailInvalid");
        }}>
          <Field name="email" type="email" label={t("email")} autoComplete="email" />
          <SubmitButton>{t("sendLink")}</SubmitButton>
        </ActionForm>
      )}
      <Link className="text-sm font-medium text-primary" href="/login">{t("login")}</Link>
    </>
  );
}

export function SetPasswordForm({ token, titleKey }: { token: string; titleKey: "resetTitle" | "inviteTitle" }) {
  const t = useTranslations("auth");
  const [done, setDone] = useState(false);
  return (
    <>
      <h1 className="text-2xl font-semibold">{t(titleKey)}</h1>
      {done ? (
        <><p role="status" className="rounded-lg bg-secondary p-3 text-sm">{t("passwordSet")}</p><Button asChild><Link href="/login">{t("login")}</Link></Button></>
      ) : !token ? <p role="alert">{t("badLink")}</p> : (
        <ActionForm onDone={() => setDone(true)} action={async (input) => {
          const v = input as Record<string, string>;
          const bad = missing(v, ["password"]);
          if (bad) return bad;
          const { error } = await authClient.resetPassword({ newPassword: v.password, token });
          return toResult(error, "badLink", "password");
        }}>
          <Field name="password" type="password" label={t("newPassword")} hint={t("passwordHint")} autoComplete="new-password" />
          <SubmitButton>{t("setPassword")}</SubmitButton>
        </ActionForm>
      )}
      <Link className="text-sm font-medium text-primary" href="/forgot-password">{t("askNewLink")}</Link>
    </>
  );
}

export function SignOutButton({ home }: { home?: boolean }) {
  const t = useTranslations("common");
  return (
    <div className="flex gap-2">
      {home && <Button asChild><Link href="/dashboard">{t("goHome")}</Link></Button>}
      <Button variant="outline" onClick={async () => { await authClient.signOut(); go("/login"); }}>{t("signOut")}</Button>
    </div>
  );
}
