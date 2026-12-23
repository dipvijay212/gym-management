import { expect, test } from "@playwright/test";
import { field, newPhone, signUpGym } from "./helpers";

test("new gym: sign up, add a member with a part-payment, receipt, check-in, collect, dashboard", async ({ page }) => {
  await signUpGym(page);
  await expect(page.getByText("Free trial: 13 days left")).toBeVisible();

  const phone = newPhone();
  const started = Date.now();
  await page.getByRole("link", { name: "Add member" }).click();
  await page.getByRole("button", { name: "Add member" }).click();
  await expect(page.getByText("Please check the highlighted fields.")).toBeVisible();
  await field(page, "name").fill("Ravi Kumar");
  await field(page, "phone").fill(phone);
  await field(page, "paidPaise").fill("1000");
  await expect(page.getByText("Balance: ₹500")).toBeVisible();
  await page.getByRole("button", { name: "Add member" }).click();
  await page.waitForURL("**/payments/*");
  expect(Date.now() - started).toBeLessThan(60_000);
  await expect(page.getByRole("heading", { name: /Receipt \d{4}-\d{2}\/0001/ })).toBeVisible();

  const pdfUrl = await page.getByRole("link", { name: "Open PDF receipt" }).getAttribute("href");
  const pdf = await page.request.get(pdfUrl!);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");

  await page.goto("/check-in");
  const box = page.getByLabel("Phone, member code or QR");
  await box.fill(phone);
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.locator("[data-outcome=allowed]")).toContainText("Ravi Kumar");
  await expect(page.locator("[data-outcome=allowed]")).toContainText("₹500");
  await page.getByRole("button", { name: "Next member" }).click();
  await box.fill(phone);
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await expect(page.locator("[data-outcome=duplicate]")).toBeVisible();

  await page.goto("/renewals?tab=dues");
  await page.getByRole("button", { name: "Collect" }).click();
  await field(page, "amountPaise").fill("501");
  await page.getByRole("dialog").getByRole("button", { name: "Collect payment" }).click();
  await expect(page.getByRole("dialog").getByText("This is more than the balance").first()).toBeVisible();
  await field(page, "amountPaise").fill("500");
  await page.getByRole("dialog").getByRole("button", { name: "Collect payment" }).click();
  await expect(page.getByText("Nobody owes you money")).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: "Collected today ₹1,500" })).toBeVisible();
  await page.getByRole("link", { name: "Active members 1" }).click();
  await expect(page.getByText("1 result")).toBeVisible();
});

test("renew early, then void and refund payments", async ({ page }) => {
  await signUpGym(page);
  await page.goto("/members/new");
  await field(page, "name").fill("Sneha Rao");
  await field(page, "phone").fill(newPhone());
  await page.getByRole("button", { name: "Add member" }).click();
  await page.waitForURL("**/payments/*");
  await page.getByRole("link", { name: "View member" }).click();
  await page.getByRole("link", { name: "Renew", exact: true }).click();
  await page.getByRole("button", { name: "Renew", exact: true }).click();
  await page.waitForURL("**/payments/*");
  await expect(page.getByRole("heading", { name: /\/0002$/ })).toBeVisible();

  await page.getByRole("button", { name: "Void" }).click();
  await page.getByLabel("Reason").fill("Wrong amount");
  await page.getByRole("dialog").getByRole("button", { name: "Void" }).click();
  await expect(page.getByText("Reason: Wrong amount")).toBeVisible();
  await page.getByRole("link", { name: "View member" }).click();
  await expect(page.getByText("Due ₹1,500").first()).toBeVisible();
  await expect(page.getByText("Upcoming")).toBeVisible();

  await page.getByRole("link", { name: /\/0001/ }).click();
  await page.getByRole("button", { name: "Refund" }).click();
  await field(page, "amountPaise").fill("500");
  await page.getByLabel("Reason").fill("Goodwill");
  await page.getByRole("dialog").getByRole("button", { name: "Refund" }).click();
  await expect(page.getByText("Refunded ₹500")).toBeVisible();
  await expect(page.getByRole("button", { name: "Void" })).toHaveCount(0);
});

test("import members from CSV", async ({ page }) => {
  await signUpGym(page);
  await page.goto("/members/import");
  const good = newPhone();
  await page.getByLabel("File").setInputFiles({ name: "members.csv", mimeType: "text/csv", buffer: Buffer.from(`Name,Mobile,Package,Expiry\nAnil,${good},Monthly,31/12/2030\nBad,123,,\n`) });
  await page.getByRole("button", { name: "Read file" }).click();
  await page.getByRole("button", { name: "Check rows" }).click();
  await expect(page.getByText("1 row ready · 1 row has a problem")).toBeVisible();
  await page.getByRole("button", { name: "Import 1 member" }).click();
  await expect(page.getByText("1 member imported")).toBeVisible();
  await page.goto(`/members?q=${good}`);
  await expect(page.getByText("Anil")).toBeVisible();
});
