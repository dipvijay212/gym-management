import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import path from "node:path";
import postgres from "postgres";
import { sslFor } from "./client";

/** Creates the restricted app role if needed, then applies every pending migration. */
export async function runMigrations(adminUrl: string, appUrl: string) {
  const app = new URL(appUrl);
  // Supabase's pooler uses "role.project" as the user name.
  const role = decodeURIComponent(app.username).split(".")[0];
  if (role !== "app_user") throw new Error('DATABASE_URL must log in as "app_user"');
  const password = decodeURIComponent(app.password);
  if (!password) throw new Error("DATABASE_URL needs a password for app_user");

  const client = postgres(adminUrl, { max: 1, prepare: false, ssl: sslFor(adminUrl), onnotice: () => {} });
  try {
    await client.begin(async (tx) => {
      await tx`select pg_advisory_xact_lock(727001)`;
      const [exists] = await tx`select 1 from pg_roles where rolname = 'app_user'`;
      const [{ sql }] = await tx<{ sql: string }[]>`
        select format(${exists ? "ALTER ROLE app_user LOGIN PASSWORD %L" : "CREATE ROLE app_user LOGIN PASSWORD %L"}::text, ${password}::text) as sql`;
      await tx.unsafe(sql);
    });
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "src/db/migrations") });
  } finally {
    await client.end();
  }
}
