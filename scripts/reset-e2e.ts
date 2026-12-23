import { execFileSync } from "node:child_process";
import postgres from "postgres";

async function main() {
  execFileSync("npx", ["tsx", "scripts/local-db.ts", "start"], { stdio: "inherit" });
  const sql = postgres("postgres://postgres:postgres@127.0.0.1:54329/postgres", { max: 1, onnotice: () => {} });
  await sql.unsafe("drop database if exists gym_e2e with (force)");
  await sql.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
