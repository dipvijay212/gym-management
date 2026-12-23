import type messages from "@/messages/en.json";

export type ErrorKey = keyof typeof messages.errors;

/** An expected problem the user can act on. The key maps to text in the translation files. */
export class AppError extends Error {
  constructor(
    public readonly key: ErrorKey,
    public readonly fields?: Record<string, ErrorKey>,
  ) {
    super(key);
  }
}

export type Result<T> = { ok: true; data: T } | { ok: false; error: ErrorKey; fields?: Record<string, ErrorKey> };
