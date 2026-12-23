/** Creates the Super Admin and prints a one-time link to set the password. */
import "./load-env";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { adminDb } from "../src/db/client";
import { gymUsers, users, verifications } from "../src/db/schema";

async function main() {
  const [email, name = "Super Admin"] = process.argv.slice(2);
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('Usage: npm run admin:create -- you@example.com "Your Name"');
  const db = adminDb();
  const [existing] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  if (existing) {
    const [gym] = await db.select().from(gymUsers).where(eq(gymUsers.userId, existing.id));
    if (gym) throw new Error("This email belongs to a gym. Use a different email for the Super Admin.");
    await db.update(users).set({ isSuperAdmin: true }).where(eq(users.id, existing.id));
  }
  const user = existing ?? (await db.insert(users).values({ email: email.toLowerCase(), name, isSuperAdmin: true }).returning())[0];
  const token = randomBytes(24).toString("base64url");
  await db.insert(verifications).values({ identifier: `reset-password:${token}`, value: user.id, expiresAt: new Date(Date.now() + 3_600_000) });
  console.log(`Super Admin ready. Set the password within 1 hour:\n${process.env.APP_URL ?? "http://localhost:3000"}/reset-password?token=${token}`);
}
main().then(() => process.exit(0), (e) => { console.error(e.message ?? e); process.exit(1); });
