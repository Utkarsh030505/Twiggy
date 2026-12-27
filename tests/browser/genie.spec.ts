import { test, expect } from "@playwright/test";
test("marketplace, interrupted checkout, change, reload and consent", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.locator(".restaurant").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByLabel("Search restaurants or dishes").fill("Sweet Corner 85");
  await expect(page.locator(".restaurant")).toHaveCount(1);
  await page.getByLabel("Search restaurants or dishes").clear();
  await button("Spicy food under ₹300").click();
  await page.getByText(/Try a demo/).click();
  await expect(button("Place order")).toBeEnabled({ timeout: 15000 });
  await page.reload();
  await button("Continue chat").click({ timeout: 10000 });
  await expect(button("Place order")).toBeEnabled();
  await page.getByLabel("Message Genie").fill("yes, but make it two");
  await button("Send message").click();
  await expect(page.getByText(/2 × Pav Bhaji/)).toBeVisible({ timeout: 10000 });
  await expect(button("Place order")).toBeEnabled();
  await button("Place order").click();
  await expect(page.getByText(/Order placed for/)).toBeVisible({
    timeout: 10000,
  });
  await button("Cancel order").click();
  await button("Confirm cancellation").click();
  await expect(page.getByText("Order cancelled.", { exact: true })).toBeVisible(
    { timeout: 10000 },
  );
});
