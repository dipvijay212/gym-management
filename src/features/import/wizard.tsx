"use client";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { ErrorKey } from "@/lib/errors";
import { previewImportAction, readFileAction, runImportAction } from "./actions";
import { guessMapping, IMPORT_FIELDS, type Mapping } from "./fields";
import type { CheckedRow } from "./service";

const SHOWN = 100;
type Table = { headers: string[]; rows: string[][] };

export function ImportWizard() {
  const t = useTranslations();
  const [file, setFile] = useState<File | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [preview, setPreview] = useState<{ rows: CheckedRow[]; valid: number } | null>(null);
  const [result, setResult] = useState<{ imported: number; failed: CheckedRow[] } | null>(null);
  const [error, setError] = useState<ErrorKey | null>(null);
  const [pending, start] = useTransition();
  const describe = (row: CheckedRow) => row.problems.map((p) => `${t(`import.fields.${p.field}`)}: ${t(`errors.${p.error}`)}`).join("; ");

  function run<T>(work: () => Promise<{ ok: true; data: T } | { ok: false; error: ErrorKey; fields?: Record<string, ErrorKey> }>, done: (data: T) => void) {
    start(async () => {
      const r = await work().catch(() => ({ ok: false, error: "unexpected" }) as const);
      if (r.ok) { setError(null); done(r.data); }
      else setError(("fields" in r && r.fields && Object.values(r.fields)[0]) || r.error);
    });
  }

  function download(rows: CheckedRow[]) {
    // A leading quote stops spreadsheet apps from running text that looks like a formula.
    const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
    const lines = [[t("import.row"), t("members.name"), t("members.phone"), t("import.problem")], ...rows.map((r) => [r.row, r.name, r.phone, describe(r)])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + lines.map((l) => l.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "import-errors.csv" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const reset = () => { setFile(null); setTable(null); setPreview(null); setResult(null); setError(null); };

  const alert = error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{t(`errors.${error}`)}</p>;

  if (result) {
    return (
      <div className="grid gap-4 rounded-xl border bg-card p-4">
        <p role="status" className="text-lg font-semibold">{t("import.done", { count: result.imported })}</p>
        {result.failed.length > 0 && <><p>{t("import.failed", { count: result.failed.length })}</p><Button variant="outline" onClick={() => download(result.failed)}>{t("import.downloadErrors")}</Button></>}
        <Button onClick={reset}>{t("import.another")}</Button>
      </div>
    );
  }
  if (table && preview) {
    const bad = preview.rows.filter((r) => r.problems.length > 0);
    const shown = [...bad, ...preview.rows.filter((r) => r.problems.length === 0)].slice(0, SHOWN);
    return (
      <div className="grid gap-4">
        <h2 className="text-lg font-semibold">{t("import.previewTitle")}</h2>
        <p>{t("import.ready", { count: preview.valid })} · {t("import.problems", { count: bad.length })}</p>
        {alert}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPreview(null)}>{t("common.back")}</Button>
          {bad.length > 0 && <Button variant="outline" onClick={() => download(bad)}>{t("import.downloadErrors")}</Button>}
          <Button disabled={pending || preview.valid === 0} onClick={() => run(() => runImportAction({ rows: table.rows, mapping }), setResult)}>{pending ? t("common.saving") : t("import.run", { count: preview.valid })}</Button>
        </div>
        {preview.rows.length > SHOWN && <p className="text-sm text-muted-foreground">{t("import.onlyFirst", { count: SHOWN })}</p>}
        <ul className="divide-y rounded-xl border bg-card">
          {shown.map((r) => (
            <li key={r.row} className="grid gap-0.5 p-3 text-sm">
              <span><span className="text-muted-foreground">{t("import.row")} {r.row}</span> · <b>{r.name || "–"}</b> · {r.phone || "–"}{r.planName && ` · ${r.planName}`}{r.endDate && ` · ${r.endDate}`}</span>
              {r.problems.length > 0 && <span className="text-destructive">{describe(r)}</span>}
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (table) {
    return (
      <div className="grid gap-4">
        <div><h2 className="text-lg font-semibold">{t("import.mapTitle")}</h2><p className="text-sm text-muted-foreground">{t("import.mapHint")} {t("import.planHint")}</p></div>
        <div className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-2">
          {IMPORT_FIELDS.map((f) => (
            <label key={f} className="grid gap-1 text-sm font-medium">{t(`import.fields.${f}`)}
              <NativeSelect value={mapping[f] ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value === "" ? undefined : Number(e.target.value) }))}>
                <option value="">{t("import.skip")}</option>
                {table.headers.map((h, i) => <option key={i} value={i}>{h || `#${i + 1}`}</option>)}
              </NativeSelect>
            </label>
          ))}
        </div>
        {alert}
        <div className="flex gap-2">
          <Button variant="outline" onClick={reset}>{t("common.back")}</Button>
          <Button disabled={pending} onClick={() => run(() => previewImportAction({ rows: table.rows, mapping }), setPreview)}>{pending ? t("common.loading") : t("import.preview")}</Button>
        </div>
      </div>
    );
  }
  return (
    <form className="grid gap-4 rounded-xl border bg-card p-4" onSubmit={(e) => {
      e.preventDefault();
      const form = new FormData();
      if (file) form.set("file", file);
      run(() => readFileAction(form), (data) => { setTable(data); setMapping(guessMapping(data.headers)); });
    }}>
      <p>{t("import.intro")} {t("import.planHint")}</p>
      <label className="grid gap-1.5 text-sm font-medium">{t("import.file")}
        <Input type="file" accept=".xlsx,.csv" className="py-2 md:py-1" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {alert}
      <Button type="submit" disabled={pending}>{pending ? t("common.loading") : t("import.upload")}</Button>
    </form>
  );
}
