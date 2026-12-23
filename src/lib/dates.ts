/**
 * All dates are plain "YYYY-MM-DD" strings. "Today" always means today in India.
 */
export type DateString = string;
export type DurationUnit = "day" | "month";

const TIME_ZONE = "Asia/Kolkata";
const istDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

export function toIstDate(at: Date): DateString {
  return istDate.format(at);
}

export function todayIst(now: Date = new Date()): DateString {
  return toIstDate(now);
}

function parse(d: DateString) {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, day };
}

function format(y: number, m: number, day: number): DateString {
  const d = new Date(Date.UTC(y, m - 1, day));
  return d.toISOString().slice(0, 10);
}

export function isValidDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const { y, m, day } = parse(d);
  return y >= 1900 && y <= 2200 && format(y, m, day) === d;
}

export function addDays(d: DateString, days: number): DateString {
  const { y, m, day } = parse(d);
  return format(y, m, day + days);
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Last valid day of a membership (inclusive). 10 Jan + 1 month = 9 Feb. 31 Jan + 1 month = 28/29 Feb. */
export function membershipEndDate(start: DateString, value: number, unit: DurationUnit): DateString {
  if (unit === "day") return addDays(start, value - 1);
  const { y, m, day } = parse(start);
  const total = y * 12 + (m - 1) + value;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  const dim = daysInMonth(ty, tm);
  // The same day exists: end the day before it. It does not exist: end on the month's last day.
  return day <= dim ? format(ty, tm, day - 1) : format(ty, tm, dim);
}

/** Early renewal starts the day after the current plan ends. Late renewal starts today. */
export function renewalStartDate(lastEnd: DateString | null, today: DateString): DateString {
  if (!lastEnd || lastEnd < today) return today;
  return addDays(lastEnd, 1);
}

/** Indian financial year, for example "2026-27" for 1 Apr 2026 to 31 Mar 2027. */
export function financialYear(d: DateString): string {
  const { y, m } = parse(d);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export function monthRange(d: DateString, offset = 0): { from: DateString; to: DateString } {
  const { y, m } = parse(d);
  const total = y * 12 + (m - 1) + offset;
  const ty = Math.floor(total / 12);
  const tm = (total % 12) + 1;
  return { from: format(ty, tm, 1), to: format(ty, tm, daysInMonth(ty, tm)) };
}

export function daysBetween(from: DateString, to: DateString): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

const display = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
export function formatDate(d: DateString | null | undefined): string {
  return d ? display.format(new Date(`${d}T00:00:00Z`)) : "–";
}

const displayTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: TIME_ZONE, day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true,
});
export function formatDateTime(at: Date | string): string {
  return displayTime.format(new Date(at));
}
