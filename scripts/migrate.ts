import "./load-env";
import postgres from "postgres";
import { runMigrations } from "../src/db/migrate";

async function main() {
  const adminUrl = process.env.DATABASE_ADMIN_URL!;
  const url = new URL(adminUrl);
  if (url.hostname === "127.0.0.1") {
    const name = url.pathname.slice(1);
    url.pathname = "/postgres";
    const sql = postgres(url.toString(), { max: 1 });
    const [found] = await sql`select 1 from pg_database where datname = ${name}`;
    if (!found) await sql.unsafe(`create database "${name}"`);
    await sql.end();
  }
  await runMigrations(adminUrl, process.env.DATABASE_URL!);
  console.log("Database is up to date");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
