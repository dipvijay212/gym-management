import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
for (const key of ["DATABASE_URL", "DATABASE_ADMIN_URL"]) {
  if (!process.env[key]) {
    console.error(`Missing ${key}. Copy .env.example to .env.local first.`);
    process.exit(1);
  }
}
