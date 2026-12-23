"use client";
import { CircleAlertIcon, CircleCheckIcon, CircleXIcon, ScanLineIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { MemberAvatar } from "@/components/shared/member-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatDateTime } from "@/lib/dates";
import type { ErrorKey } from "@/lib/errors";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { checkInAction } from "./actions";
import type { CheckInResult } from "./service";

const LOOK = {
  allowed: { box: "bg-emerald-700 text-white", Icon: CircleCheckIcon },
  overridden: { box: "bg-emerald-700 text-white", Icon: CircleCheckIcon },
  duplicate: { box: "bg-amber-300 text-amber-950", Icon: CircleAlertIcon },
  denied: { box: "bg-red-700 text-white", Icon: CircleXIcon },
} as const;

export function CheckIn() {
  const t = useTranslations("checkin");
  const e = useTranslations("errors");
  const input = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [reason, setReason] = useState("");
  const [pending, start] = useTransition();

  const send = useCallback((text: string, overrideReason?: string) => {
    start(async () => {
      const r = await checkInAction({ query: text, override: overrideReason !== undefined, overrideReason: overrideReason ?? null })
        .catch(() => ({ ok: false, error: "unexpected" }) as const);
      setError(r.ok ? null : r.error);
      if (r.ok) setResult(r.data);
      else if (overrideReason === undefined) setResult(null);
    });
  }, []);
  const onScan = useCallback((text: string) => {
    setScanning(false);
    setQuery(text);
    setReason("");
    send(text);
  }, [send]);

  function next() {
    setResult(null); setError(null); setQuery(""); setReason("");
    requestAnimationFrame(() => input.current?.focus());
  }

  return (
    <div className="mx-auto grid max-w-lg gap-4">
      {!result && (
        <form className="grid gap-3" onSubmit={(ev) => { ev.preventDefault(); if (query.trim() && !pending) { setReason(""); send(query.trim()); } }}>
          <label className="grid gap-1.5 font-medium">{t("label")}
            <Input ref={input} value={query} onChange={(ev) => setQuery(ev.target.value)} autoFocus autoComplete="off" className="h-14 text-xl md:h-14 md:text-xl" />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Button type="submit" className="h-14 text-base md:h-14" disabled={pending || !query.trim()}>{t("submit")}</Button>
            <Button type="button" variant="outline" className="h-14 text-base md:h-14" onClick={() => setScanning((s) => !s)}><ScanLineIcon />{scanning ? t("stopScan") : t("scan")}</Button>
          </div>
          {scanning && <Scanner onScan={onScan} />}
        </form>
      )}
      {error && <p role="alert" className="rounded-xl bg-red-700 p-4 text-lg font-medium text-white">{e(error)}</p>}
      {result && <ResultCard result={result} />}
      {result?.outcome === "denied" && (result.canOverride ? (
        <form className="grid gap-2 rounded-xl border bg-card p-4" onSubmit={(ev) => { ev.preventDefault(); if (!pending) send(query.trim(), reason); }}>
          <label className="grid gap-1.5 text-sm font-medium">{t("overrideReason")}<Input value={reason} onChange={(ev) => setReason(ev.target.value)} /></label>
          <Button type="submit" variant="outline" disabled={pending}>{t("allowAnyway")}</Button>
        </form>
      ) : <p className="text-center text-muted-foreground">{t("noOverride")}</p>)}
      {result && <Button className="h-14 text-base md:h-14" onClick={next}>{t("nextMember")}</Button>}
    </div>
  );
}

function ResultCard({ result }: { result: CheckInResult }) {
  const t = useTranslations("checkin");
  const { outcome, member } = result;
  const { box, Icon } = LOOK[outcome];
  const why = member.status === "expired" ? t("deniedExpired") : member.status === "upcoming" ? t("deniedUpcoming") : member.status === "cancelled" ? t("deniedCancelled") : t("deniedNone");
  return (
    <section role="status" data-outcome={outcome} className={cn("grid justify-items-center gap-3 rounded-2xl p-6 text-center", box)}>
      <p className="flex items-center gap-2 text-2xl font-bold"><Icon className="size-8" aria-hidden />{t(outcome)}</p>
      {outcome === "denied" && <p className="text-lg">{why}</p>}
      <MemberAvatar id={member.id} name={member.name} hasPhoto={member.hasPhoto} className="size-28 text-3xl" />
      <Link href={`/members/${member.id}`} className="text-2xl font-semibold underline-offset-4 hover:underline">{member.name}</Link>
      <dl className="grid w-full grid-cols-2 gap-2 text-lg">
        <div><dt className="text-sm opacity-90">{t("expiry")}</dt><dd className="font-semibold">{formatDate(member.endDate)}</dd></div>
        <div><dt className="text-sm opacity-90">{t("dues")}</dt><dd className="font-semibold">{formatMoney(member.due)}</dd></div>
      </dl>
      {outcome === "duplicate" && result.lastCheckInAt && <p>{t("lastVisit", { time: formatDateTime(result.lastCheckInAt) })}</p>}
    </section>
  );
}

function Scanner({ onScan }: { onScan: (text: string) => void }) {
  const t = useTranslations("checkin");
  const video = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    (async () => {
      try {
        const [{ default: jsQR }, opened] = await Promise.all([
          import("jsqr"),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }),
        ]);
        stream = opened;
        const el = video.current;
        if (stopped || !el) return stream.getTracks().forEach((track) => track.stop());
        el.srcObject = stream;
        await el.play();
        const read = () => {
          if (stopped) return;
          if (el.videoWidth) {
            const scale = Math.min(1, 640 / el.videoWidth);
            canvas.width = el.videoWidth * scale;
            canvas.height = el.videoHeight * scale;
            context.drawImage(el, 0, 0, canvas.width, canvas.height);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(image.data, image.width, image.height);
            if (code?.data) return onScan(code.data.slice(0, 100));
          }
          timer = window.setTimeout(read, 150);
        };
        read();
      } catch {
        if (!stopped) setFailed(true);
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [onScan]);
  if (failed) return <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{t("cameraError")}</p>;
  return (
    <div className="grid gap-2">
      <video ref={video} muted playsInline className="aspect-square w-full rounded-xl bg-black object-cover" />
      <p className="text-center text-sm text-muted-foreground">{t("scanHint")}</p>
    </div>
  );
}
