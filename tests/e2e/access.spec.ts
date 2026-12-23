import { expect, test } from "@playwright/test";
import { linkFromEmail, login, PASSWORD, signUpGym, unique } from "./helpers";

test("staff: invite, limited access, and logged out when deactivated", async ({ page, browser }) => {
  await signUpGym(page);
  const email = `staff-${unique()}@example.com`;
  await page.goto("/settings/staff");
  await page.getByRole("button", { name: "Add staff" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Neha Staff");
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByRole("button", { name: "Add staff" }).click();
  await expect(page.getByText("Staff added.", { exact: false })).toBeVisible();

  const staff = await (await browser.newContext()).newPage();
  await staff.goto(await linkFromEmail(email));
  await staff.getByLabel("New password").fill(PASSWORD);
  await staff.getByRole("button", { name: "Set password" }).click();
  await expect(staff.getByText("Password saved")).toBeVisible();
  await login(staff, email);
  await staff.waitForURL("**/dashboard");
  await expect(staff.getByText("Collected today")).toBeVisible();
  await expect(staff.getByText("Collected this month")).toHaveCount(0);
  for (const path of ["/settings", "/settings/staff", "/settings/audit-log"]) {
    await staff.goto(path);
    await expect(staff.getByText("You do not have access")).toBeVisible();
  }
  await staff.goto("/admin/gyms");
  await staff.waitForURL("**/dashboard");

  await page.getByRole("button", { name: "Deactivate" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("Inactive", { exact: true }).last()).toBeVisible();
  await staff.goto("/members");
  await staff.waitForURL("**/login");
});

test("one gym cannot open another gym's pages or files", async ({ page, browser }) => {
  await login(page, "owner1@example.com");
  await page.waitForURL("**/dashboard");
  await page.goto("/members");
  const member = await page.locator('main a[href^="/members/"]:not([href="/members/new"])').first().getAttribute("href");
  await page.goto("/payments");
  const payment = await page.locator('main a[href^="/payments/"]').first().getAttribute("href");
  const other = await (await browser.newContext()).newPage();
  await login(other, "owner2@example.com");
  await other.waitForURL("**/dashboard");
  for (const path of [member!, `${member}/edit`, `${member}/renew`, payment!]) {
    await other.goto(path);
    await expect(other.getByText("Page not found")).toBeVisible();
  }
  expect((await other.request.get(`/api/receipts/${payment!.split("/").pop()}`)).status()).toBe(404);
  const anonymous = await (await browser.newContext()).newPage();
  await anonymous.goto(member!);
  await anonymous.waitForURL("**/login");
});

test("password reset by email; the link works once", async ({ page }) => {
  const email = await signUpGym(page);
  await page.context().clearCookies();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.getByText("a link is on its way")).toBeVisible();
  const link = await linkFromEmail(email);
  for (const text of ["Password saved", "not valid or has expired"]) {
    await page.goto(link);
    await page.getByLabel("New password").fill("new-password-1");
    await page.getByRole("button", { name: "Set password" }).click();
    await expect(page.getByText(text, { exact: false })).toBeVisible();
  }
  await login(page, email);
  await expect(page.getByText("Wrong email or password")).toBeVisible();
  await login(page, email, "new-password-1");
  await page.waitForURL("**/dashboard");
});

test("login attempts are limited", async ({ page }) => {
  const email = `nobody-${unique()}@example.com`;
  const send = () => page.request.post("/api/auth/sign-in/email", { data: { email, password: "wrong-password" }, headers: { origin: "http://localhost:3100" } });
  for (let i = 0; i < 8; i++) expect((await send()).status()).toBe(401);
  expect((await send()).status()).toBe(429);
});

test("Super Admin suspends and reactivates a gym, and records a payment", async ({ page, browser }) => {
  const name = `Gym ${unique()}`;
  const owner = await (await browser.newContext()).newPage();
  await signUpGym(owner, name);
  await login(page, "admin@example.com");
  await page.waitForURL("**/admin/gyms");
  await page.goto(`/admin/gyms?q=${encodeURIComponent(name)}`);
  await page.getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Suspend gym" }).click();
  await page.getByLabel("Reason").fill("Unpaid");
  await page.getByRole("dialog").getByRole("button", { name: "Suspend gym" }).click();
  await expect(page.getByRole("button", { name: "Reactivate gym" })).toBeVisible();
  await owner.goto("/members");
  await expect(owner.getByText("This gym is suspended")).toBeVisible();
  await page.getByRole("button", { name: "Reactivate gym" }).click();
  await expect(page.getByRole("button", { name: "Suspend gym" })).toBeVisible();
  await owner.goto("/members");
  await expect(owner.getByRole("heading", { name: "Members" })).toBeVisible();
  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText("Access is valid till", { exact: false })).toBeVisible();
  await owner.goto("/settings/subscription");
  await expect(owner.getByText("Starter")).toBeVisible();
});
