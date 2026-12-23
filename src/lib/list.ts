export const PAGE_SIZE = 20;
export type SearchParams = Promise<Record<string, string | string[] | undefined>>;
export interface Page<T> { rows: T[]; total: number; page: number }

export function param(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 100) ?? "";
}
export function pageNumber(params: Record<string, string | string[] | undefined>): number {
  const n = Number(param(params, "page"));
  return Number.isInteger(n) && n > 0 && n < 100_000 ? n : 1;
}
export function oneOf<T extends string>(value: string, allowed: readonly T[]): T | null {
  return (allowed as readonly string[]).includes(value) ? (value as T) : null;
}
/** Text for ILIKE, with wildcards escaped. */
export function like(q: string): string {
  return `%${q.replace(/[\\%_]/g, "\\$&")}%`;
}
/** Rows from a query that selects count(*) over() as total. */
export function toPage<T extends { total: number }>(rows: Iterable<T>, page: number): Page<T> {
  const list = [...rows];
  return { rows: list, total: list[0]?.total ?? 0, page };
}
