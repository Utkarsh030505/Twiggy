import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

const first = `one-${randomUUID()}@example.test`;
const second = `two-${randomUUID()}@example.test`;

test("two accounts keep independent preferences across reload and login", async ({
  page,
}) => {
  const fillAccount = async (email: string, action: string) => {
    await page.getByLabel("Email address").fill(email);
    await page
      .getByPlaceholder(/characters|your password/)
      .fill("sample-pass-987654");
    await page.getByRole("button", { name: action, exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Food preferences" }),
    ).toBeVisible({ timeout: 10000 });
  };
  async function logout() {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(
      page.getByRole("heading", { name: "Welcome back" }),
    ).toBeVisible();
    expect((await page.request.get("/api/profile")).status()).toBe(401);
  }
  const anonymous = await page.request.get("/api/profile");
  expect(anonymous.status()).toBe(401);
  expect((await page.request.get("/api/profile/orders")).status()).toBe(401);
  await page.goto("/account");
  await expect(page.getByText("Create an account")).toBeVisible();
  await page.screenshot({ path: "test-results/account.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/mobile.png" });
  await fillAccount(first, "Create account");
  await page.getByLabel("City").selectOption("Bengaluru");
  await page.getByLabel("Demo delivery address").fill("Sample Lane 11");
  await page.getByText("Jain", { exact: true }).click();
  await page.getByText("Peanut", { exact: true }).click();
  const save = page.getByRole("button", { name: "Save preferences" });
  await page.route("**/api/profile", route => route.fulfill({
    status: 503, json: { error: "Save failed" },
  }), { times: 1 });
  await save.click();
  await expect(page.locator("form [role=alert]")).toHaveText("Save failed");
  await expect(page.getByLabel("Demo delivery address")).toHaveValue("Sample Lane 11");
  await save.click();
  await expect(page).toHaveURL("/");
  await page.locator(".restaurant").filter({hasText: "Chaat Hub 1"}).first().click();
  await page.locator(".item").filter({hasText: "Idli Sambar"}).first()
    .getByRole("button", {name:"Add"}).click();
  await page.getByRole("button", {name:"Review order"}).click();
  await page.getByRole("button", {name:"Place order"}).click();
  await expect(page.getByText(/Order placed for/)).toBeVisible();
  await page.getByRole("button", {name:"Close",exact:true}).click();
  await page.getByRole("link", {name:"Profile"}).click();
  await expect(page.getByLabel("Peanut")).toBeChecked();
  await page.screenshot({
    path: "test-results/preferences.png",
    fullPage: true,
  });
  const history = page.getByRole("button", {name:"Order history"});
  await history.click();
  await expect(page.locator(".history")).toContainText("Idli Sambar");
  await page.screenshot({ path: "test-results/history.png", fullPage: true });
  await logout();
  await page.getByRole("button", { name: "Create account" }).click();
  await fillAccount(second, "Create account");
  await expect(page.getByLabel("Demo delivery address")).toHaveValue("");
  await expect(page.getByLabel("Peanut")).not.toBeChecked();
  await history.click();
  await expect(page.getByText("No orders yet")).toBeVisible();
  await logout();
  await fillAccount(first, "Sign in");
  await expect(page.getByLabel("Demo delivery address")).toHaveValue(
    "Sample Lane 11",
  );
  await expect(page.getByLabel("Jain")).toBeChecked();
  expect(await page.evaluate(() => document.cookie)).toBe("");
});
