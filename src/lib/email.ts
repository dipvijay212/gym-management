import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer from "nodemailer";

export async function sendEmail(message: { to: string; subject: string; text: string }) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM } = process.env;
  if (!SMTP_HOST) {
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(process.env.APP_URL ?? "");
    if (!local) throw new Error("SMTP_HOST is not set, so email cannot be sent");
    const dir = path.join(process.cwd(), ".local", "mail");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${Date.now()}-${message.to.replace(/[^a-z0-9.@-]/gi, "_")}.txt`);
    await writeFile(file, `To: ${message.to}\nSubject: ${message.subject}\n\n${message.text}\n`);
    console.info(`Email saved to ${file}`);
    return;
  }
  const port = Number(SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port, secure: port === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
  });
  await transport.sendMail({ from: EMAIL_FROM, ...message });
}
