"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition, type ComponentProps } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/errors";

/** Runs a one-tap server action, for changes that are easy to undo. */
export function ActionButton({
  action, input, success, children, ...props
}: { action: (input: unknown) => Promise<Result<unknown>>; input: unknown; success?: string } & ComponentProps<typeof Button>) {
  const t = useTranslations("errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      type="button" variant="outline" disabled={pending} {...props}
      onClick={() => start(async () => {
        const result = await action(input).catch(() => ({ ok: false, error: "unexpected" }) as const);
        if (!result.ok) return void toast.error(t(result.error));
        if (success) toast.success(success);
        router.refresh();
      })}
    >
      {children}
    </Button>
  );
}
