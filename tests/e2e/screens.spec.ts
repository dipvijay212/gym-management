import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("every screen loads on a phone without errors or sideways scrolling", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()}: ${m.text()}`); });
  await login(page, "owner1@example.com");
  await page.waitForURL("**/dashboard");
  await page.goto("/members?status=current");
  const member = await page.locator('main a[href^="/members/"]:not([href="/members/new"])').first().getAttribute("href");
  await page.goto("/payments");
  const payment = await page.locator('main a[href^="/payments/"]').first().getAttribute("href");
  const paths = ["/dashboard", "/members", "/members/new", member!, `${member}/edit`, `${member}/renew`, "/members/import", "/check-in", "/attendance", "/renewals", "/renewals?tab=expired",
    "/renewals?tab=dues", "/payments", payment!, "/plans", "/settings", "/settings/staff", "/settings/subscription", "/settings/audit-log", "/members?q=zzzz"];
  for (const [i, path] of paths.entries()) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/screens/${String(i).padStart(2, "0")}.png` });
  }
  expect(problems).toEqual([]);
});
