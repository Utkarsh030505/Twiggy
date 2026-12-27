import { test, expect } from "@playwright/test";

test("cart checkout stays in the drawer and supports consecutive orders", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 390, height: 844 });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const requests: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/genie")) requests.push(r.method());
  });
  await page.goto("/");
  const add = async (name: string) => {
    await page
      .locator(".restaurant")
      .filter({ hasText: "Chaat Hub 1" })
      .first()
      .click();
    await page
      .locator(".item")
      .filter({ hasText: name })
      .first()
      .getByRole("button", { name: "Add" })
      .click();
  };
  await add("Idli Sambar");
  await page.getByText(/Try a demo/).click();
  const ids = new Set<string>();
  for (const dish of ["Idli Sambar", "Mysore Masala Dosa"]) {
    await expect(button("Review order")).toBeEnabled({ timeout: 15000 });
    await expect(page.locator(".basket")).toContainText(dish);
    const before = requests.length;
    await button("Place order").click();
    await expect(button("Confirm order")).toBeEnabled();
    await expect(
      page.getByRole("heading", { name: "Your cart" }),
    ).toBeVisible();
    await expect(
      page.locator(".drawer").evaluate((d) => d.scrollWidth <= d.clientWidth),
    ).resolves.toBe(true);
    if (ids.size === 1)
      await page.screenshot({ path: "test-results/cart-second.png" });
    const placed = page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/checkout") &&
        r.request().postDataJSON().action === "place",
    );
    await button("Confirm order").click();
    const { order } = await (await placed).json();
    ids.add(order.order_id);
    expect(order.items[0].name).toBe(dish);
    await expect(
      page.getByText("Your cart is empty", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Order placed", { exact: true })).toBeVisible();
    expect(requests.length).toBe(before);
    if (ids.size === 1) {
      await button("Close").click();
      await add("Mysore Masala Dosa");
    }
  }
  expect(ids.size).toBe(2);
  await button("Track order").click();
  await expect(page.locator(".feed")).toContainText("Your order is");
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Mysore Masala Dosa · ₹343",
  );
  const picker = page.getByLabel("Choose order");
  await expect(picker.locator("option")).toHaveCount(2);
  await picker.selectOption([...ids][0]);
  await button("Track order").click();
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Idli Sambar · ₹286",
  );
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Chaat Hub 1",
  );
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Simulated delivery in",
  );
  await page.reload();
  await button("Continue chat").click();
  await expect(picker.locator("option")).toHaveCount(2);
  await picker.selectOption([...ids][0]);
  await button("Cancel order").click();
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Idli Sambar · ₹286",
  );
  await button("Confirm cancellation").click();
  await expect(page.locator(".orderSummary")).toContainText("Order cancelled");
  await picker.selectOption([...ids][1]);
  await button("Track order").click();
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Mysore Masala Dosa · ₹343",
  );
  await expect(page.locator(".feed .genie").last()).toContainText(
    "Simulated delivery in",
  );
  for (const width of [954, 654, 390, 320]) {
    await page.setViewportSize({ width, height: 686 });
    const status = await page.locator(".recentOrder").boundingBox();
    const log = await page.getByRole("log").boundingBox();
    const input = await page.locator(".ask.reply").boundingBox();
    expect(status!.y + status!.height).toBeLessThanOrEqual(log!.y);
    expect(log!.height).toBeGreaterThan(225);
    expect(log!.y + log!.height).toBeLessThanOrEqual(input!.y);
    expect(input!.y + input!.height).toBeLessThanOrEqual(686);
    expect(
      await page
        .locator(".drawer")
        .evaluate((d) => d.scrollWidth <= d.clientWidth),
    ).toBe(true);
    await expect
      .poll(() =>
        page
          .locator(".feed .genie")
          .last()
          .evaluate(
            (el) =>
              el.getBoundingClientRect().bottom <=
              el.parentElement!.getBoundingClientRect().bottom,
          ),
      )
      .toBe(true);
    if (width === 954 || width === 390)
      await page.screenshot({ path: "test-results/status-" + width + ".png" });
  }
  await button("Close").click();
  // Simulate the delivered event without waiting for the 90-second simulator.
  await page.route("**/api/genie", async (route) => {
    const response = await route.fetch();
    const events = (await response.text())
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
    for (const e of events)
      if (e.order)
        Object.assign(e.order, { status: "DELIVERED", can_cancel: false });
    await route.fulfill({
      response,
      body: events.map((e) => JSON.stringify(e)).join("\n") + "\n",
    });
  });
  await page.getByRole("button", { name: /^Cart,/ }).click();
  await expect(page.getByText("Order delivered")).toBeVisible();
  await button("Dismiss order status").click();
  await expect(page.locator(".orderSummary")).toContainText("Order cancelled");
  await button("Dismiss order status").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator(".recentOrder")).toHaveCount(0);
  await page.reload();
  await button("Continue chat").click();
  await expect(page.getByRole("log")).toContainText("Your order is");
  await expect(page.getByLabel("Message Genie")).toBeEnabled();
  await page.unrouteAll({ behavior: "wait" });
  await expect(page.locator(".recentOrder")).toHaveCount(0);
});

test("direct checkout enforces preview, owner, extra consent and single use", async ({
  request,
}) => {
  const create = async () => {
    const res = await request.post("/api/eval/token", {
      data: { city: "Pune", diet: "veg", allergens: [], budget: 3000 },
    });
    return { authorization: "Bearer " + (await res.json()).token };
  };
  const headers = await create();
  const post = (data: object, auth = headers) =>
    request.post("/api/checkout", { headers: auth, data });
  const initial = await request.get("/api/genie", { headers });
  const { conversation, version, interrupt } = (await initial.text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .find((e) => e.state).state;
  await request.post("/api/genie", {
    headers,
    data: {
      conversation,
      version,
      interrupt,
      reply: crypto.randomUUID(),
      text: "Add",
      edit: { dish_id: "D0559", quantity: 21 },
    },
  });
  expect((await post({ action: "place" })).status()).toBe(400);
  expect(
    (
      await post({ action: "preview" }, { authorization: "Bearer invalid" })
    ).status(),
  ).toBe(401);
  const start = async () =>
    (await (await post({ action: "preview" })).json()).review;
  const abandoned = await start();
  expect((await post({ action: "stop", ref: abandoned.ref })).ok()).toBe(true);
  expect((await post({ action: "place", ref: abandoned.ref })).status()).toBe(
    409,
  );
  const { ref, amount } = await start();
  expect(amount).toBe(true);
  expect((await post({ action: "place", ref })).status()).toBe(409);
  expect((await post({ action: "amount", ref, total: 2000 })).status()).toBe(
    409,
  );
  const review = (
    await (await post({ action: "amount", ref, total: 2100 })).json()
  ).review;
  expect(review.amount).toBe(false);
  const confirm = { action: "place", ref: review.ref };
  expect((await post(confirm, await create())).status()).toBe(409);
  expect((await post({ action: "place", ref })).status()).toBe(409);
  const results = await Promise.all([post(confirm), post(confirm)]);
  expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
});

test("Delhi checkout via Review order works at a second restaurant while the first order is active", async ({
  page,
}) => {
  test.setTimeout(90000);
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.setViewportSize({ width: 752, height: 686 });
  await page.goto("/");
  await button("Bengaluru").click();
  await button("Delhi").click();
  for (const [restaurant, name, total] of [
    ["Dragon Express 9", "Jeera Rice", 341],
    ["Royal Point 3", "Veg Manchurian", 231],
  ] as const) {
    await page
      .locator(".restaurant")
      .filter({ hasText: restaurant })
      .first()
      .click();
    await page
      .locator(".item")
      .filter({ hasText: name })
      .filter({ hasText: "₹" + total })
      .first()
      .getByRole("button", { name: "Add" })
      .click();
    if (total === 341) await page.getByText(/Try a demo/).click();
    await expect(button("Review order")).toBeEnabled({ timeout: 15000 });
    if (total === 231) {
      await expect(page.locator(".recentOrder")).toContainText("₹341");
      await expect(button("Track order")).toBeEnabled();
      await page.screenshot({ path: "test-results/cart-delhi.png" });
    }
    await button("Review order").click();
    await button("Place order").click();
    await expect(
      page.getByText("Order placed for ₹" + total, { exact: false }),
    ).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".recentOrder")).toContainText("₹" + total);
    await button("Close").click();
  }
});
