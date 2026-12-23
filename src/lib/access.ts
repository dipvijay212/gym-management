import { addDays, daysBetween, type DateString } from "./dates";

export const GRACE_DAYS = 7;
export const TRIAL_DAYS = 14;
export type AccessState = "trial" | "active" | "grace" | "readonly" | "suspended";

export interface Access {
  state: AccessState;
  endsOn: DateString | null;
  /** Last day of full use, including the grace period. */
  graceEndsOn: DateString | null;
  daysLeft: number;
  canWrite: boolean;
}

/** Works out what a gym may do today. Calculated on every request, never stored. */
export function gymAccess(
  sub: { kind: "trial" | "paid"; endsOn: DateString } | null,
  suspended: boolean,
  today: DateString,
): Access {
  const endsOn = sub?.endsOn ?? null;
  const graceEndsOn = endsOn ? addDays(endsOn, GRACE_DAYS) : null;
  const daysLeft = endsOn ? daysBetween(today, endsOn) : 0;
  let state: AccessState;
  if (suspended) state = "suspended";
  else if (!endsOn || !graceEndsOn || today > graceEndsOn) state = "readonly";
  else if (today > endsOn) state = "grace";
  else state = sub!.kind === "trial" ? "trial" : "active";
  return { state, endsOn, graceEndsOn, daysLeft, canWrite: state === "trial" || state === "active" || state === "grace" };
}
