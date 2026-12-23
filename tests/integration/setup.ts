import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { runMigrations } from "@/db/migrate";

const base = "127.0.0.1:54329";
export default async function setup() {
  execFileSync("npx", ["tsx", "scripts/local-db.ts", "start"], { stdio: "ignore" });
  const sql = postgres(`postgres://postgres:postgres@${base}/postgres`, { max: 1 });
  await sql.unsafe("drop database if exists gym_test with (force)");
  await sql.unsafe("create database gym_test");
  await sql.end();
  await runMigrations(`postgres://postgres:postgres@${base}/gym_test`, `postgres://app_user:app_password@${base}/gym_test`);
}
