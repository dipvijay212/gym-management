"use server";
import type { Result } from "@/lib/errors";
import { write } from "@/lib/session";
import { z } from "zod";
import { readTable } from "./parse";
import { importSchema, previewImport, runImport } from "./service";

export async function readFileAction(form: FormData): Promise<Result<{ headers: string[]; rows: string[][] }>> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "checkFields", fields: { file: "required" } };
  return write("members.import", z.object({}), {}, () => readTable(file));
}
export async function previewImportAction(input: unknown) {
  return write("members.import", importSchema, input, previewImport);
}
export async function runImportAction(input: unknown) {
  return write("members.import", importSchema, input, runImport);
}
