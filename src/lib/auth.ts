import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { randomBytes } from "node:crypto";
import { adminDb } from "@/db/client";
import * as schema from "@/db/schema";
import { sendEmail } from "./email";
import { allowHit } from "./rate-limit";

const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const RESET_HOURS = 1;
const INVITE_DAYS = 7;

/** [per email, per IP] allowed in each 15 minutes. */
const LIMITS: Record<string, [number, number]> = {
  "/sign-in/email": [8, 40],
  "/sign-up/email": [5, 10],
  "/request-password-reset": [3, 15],
  "/reset-password": [10, 20],
};

function create() {
  return betterAuth({
    baseURL: appUrl,
    secret: process.env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(adminDb(), {
      provider: "pg",
      schema: { user: schema.users, session: schema.sessions, account: schema.accounts, verification: schema.verifications },
    }),
    advanced: { database: { generateId: "uuid" } },
    user: { additionalFields: { isSuperAdmin: { type: "boolean", input: false, defaultValue: false } } },
    // Sessions live in Postgres and are checked there each time, so removing staff takes effect at once.
    session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24, cookieCache: { enabled: false } },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: RESET_HOURS * 3600,
      sendResetPassword: async ({ user, token }) => {
        const t = await getTranslations("email");
        await sendEmail({
          to: user.email,
          subject: t("resetSubject"),
          text: t("resetBody", { name: user.name, link: `${appUrl}/reset-password?token=${token}`, hours: RESET_HOURS }),
        });
      },
    },
    rateLimit: { enabled: false }, // replaced by the Postgres limiter below
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const limit = LIMITS[ctx.path];
        if (!limit) return;
        const ip = ctx.headers?.get("x-forwarded-for")?.split(",")[0].trim() || "local";
        const email = typeof ctx.body?.email === "string" ? ctx.body.email.trim().toLowerCase() : null;
        const okIp = await allowHit(`${ctx.path}|ip|${ip}`, limit[1], 900);
        const okEmail = email ? await allowHit(`${ctx.path}|email|${email}`, limit[0], 900) : true;
        if (!okIp || !okEmail) throw new APIError("TOO_MANY_REQUESTS", { message: "Too many attempts", code: "TOO_MANY_REQUESTS" });
      }),
    },
    plugins: [nextCookies()],
  });
}

const globals = globalThis as unknown as { __auth?: ReturnType<typeof create> };
export function auth() {
  return (globals.__auth ??= create());
}

/** Creates a login without a password and returns a one-time link to set it. */
export async function createInviteLink(userId: string): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  const context = await auth().$context;
  await context.internalAdapter.createVerificationValue({
    identifier: `reset-password:${token}`,
    value: userId,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
  });
  return `${appUrl}/accept-invite?token=${token}`;
}

export async function endSessions(userId: string) {
  await adminDb().delete(schema.sessions).where(eq(schema.sessions.userId, userId));
}
