/** Runs a real Postgres 17 from node_modules for local development and tests. No Docker needed. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const PORT = "54329";
const root = process.cwd();
const dataDir = path.join(root, ".local", "pg");
const logFile = path.join(root, ".local", "pg.log");

function binDir() {
  const pkg = `@embedded-postgres/${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
  const entry = createRequire(import.meta.url).resolve(pkg);
  return path.join(entry.slice(0, entry.lastIndexOf("dist")), "native", "bin");
}

function run(bin: string, args: string[]) {
  execFileSync(path.join(binDir(), bin), args, { stdio: ["ignore", "ignore", "inherit"] });
}

function isRunning() {
  try {
    execFileSync(path.join(binDir(), "pg_ctl"), ["status", "-D", dataDir], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const command = process.argv[2];
if (command === "start") {
  if (!existsSync(path.join(dataDir, "PG_VERSION"))) {
    mkdirSync(path.dirname(dataDir), { recursive: true });
    const pw = path.join(root, ".local", "pw");
    writeFileSync(pw, "postgres");
    run("initdb", ["-D", dataDir, "-U", "postgres", "-A", "scram-sha-256", `--pwfile=${pw}`, "-E", "UTF8", "--locale=C"]);
    rmSync(pw);
  }
  if (!isRunning()) {
    run("pg_ctl", ["start", "-w", "-D", dataDir, "-l", logFile, "-o", `-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=`]);
  }
  console.log(`Local Postgres is running on 127.0.0.1:${PORT}`);
} else if (command === "stop") {
  if (isRunning()) run("pg_ctl", ["stop", "-m", "fast", "-D", dataDir]);
  console.log("Local Postgres is stopped");
} else {
  console.error("Usage: local-db.ts start|stop");
  process.exit(1);
}
