import { expect, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const PASSWORD = "password123";
export const unique = () => `${Date.now()}${Math.floor(Math.random() * 1e6)}`;
export const newPhone = () => `7${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`;

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

export async function signUpGym(page: Page, gymName = "Test Fitness") {
  const email = `owner-${unique()}@example.com`;
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Asha Owner");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL("**/setup");
  await page.getByLabel("Gym name").fill(gymName);
  await page.getByLabel("Phone").fill("9876543210");
  await page.getByLabel("Address").fill("12 MG Road");
  await page.getByLabel("City").fill("Pune");
  await page.getByLabel("PIN code").fill("411001");
  await page.getByLabel("State").fill("Maharashtra");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Plan name").fill("Monthly");
  await page.getByLabel("Price").fill("1500");
  await page.getByRole("button", { name: "Finish setup" }).click();
  await page.waitForURL("**/dashboard");
  return email;
}

export async function linkFromEmail(to: string): Promise<string> {
  const dir = path.join(process.cwd(), ".local", "mail");
  let link = "";
  await expect.poll(() => {
    const file = readdirSync(dir).filter((f) => f.includes(to.replace(/[^a-z0-9.@-]/gi, "_"))).sort().pop();
    link = (file && /https?:\/\/\S+/.exec(readFileSync(path.join(dir, file), "utf8"))?.[0]) || "";
    return link;
  }).not.toBe("");
  return link;
}
export const field = (page: Page, name: string) => page.locator(`[name=${name}]`);
