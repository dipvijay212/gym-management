import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** Supabase needs an encrypted connection; the local test database has none. */
export function sslFor(url: string): "require" | false {
  return ["127.0.0.1", "localhost"].includes(new URL(url).hostname) ? false : "require";
}

export type Database = PostgresJsDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const globals = globalThis as unknown as { __appDb?: Database; __adminDb?: Database };

function connect(name: "DATABASE_URL" | "DATABASE_ADMIN_URL", max: number): Database {
  const url = process.env[name];
  if (!url) throw new Error(`${name} is not set`);
  // prepare: false is required by Supabase's transaction pooler.
  return drizzle(postgres(url, { max, prepare: false, idle_timeout: 30, ssl: sslFor(url) }), { schema });
}

/** Everyday connection. Row Level Security applies; use it through withGym(). */
export function appDb(): Database {
  return (globals.__appDb ??= connect("DATABASE_URL", 10));
}

/** Bypasses tenant isolation. Only for login, gym sign-up and Super Admin code. */
export function adminDb(): Database {
  return (globals.__adminDb ??= connect("DATABASE_ADMIN_URL", 5));
}
