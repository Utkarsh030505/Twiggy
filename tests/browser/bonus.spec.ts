import { test, expect } from "@playwright/test";
test("voice draft, Hinglish preview and shared cart boundaries", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(90000);
  const profile = {
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
    budget: 1500,
  };
  const res = await request.post("/api/eval/token", { data: profile });
  const { token } = await res.json();
  await page.addInitScript(
    ({ profile, token }) => {
      sessionStorage.setItem(
        "demo",
        JSON.stringify({
          profile: { ...profile, address: "Demo address" },
          token,
        }),
      );
      Object.defineProperty(window, "SpeechRecognition", {
        value: class {
          onresult!: (e: unknown) => void;
          onend!: () => void;
          start() {
            this.onresult({
              results: [[{ transcript: "dosa chahiye, moongfali nahi" }]],
            });
            this.onend();
          }
        },
      });
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          cancel() {},
          speak(s: { text: string }) {
            document.body.dataset.read = s.text;
          },
        },
      });
    },
    { profile, token },
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await button("Speak your request").click();
  await expect(page.getByLabel("Ask Genie")).toHaveValue(
    "dosa chahiye, moongfali nahi",
  );
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await button("Open Genie").click();
  await expect(button("Place order")).toBeEnabled({ timeout: 15000 });
  await expect(page.locator(".basket .item").first()).toContainText(/dosa/i);
  await button("Read aloud").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-read",
    /Order kar doon/,
  );
  await button("Start a group order").click();
  const link = await page.getByLabel("Group invite link").inputValue();
  expect(link).toContain("/group#");
  const guest = await browser.newPage({
    viewport: { width: 320, height: 740 },
  });
  await guest.goto(link);
  const add = guest.getByRole("button", { name: /^Add / }).first();
  await expect(add).toBeEnabled();
  expect(
    await guest.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await guest.screenshot({ path: "test-results/group.png" });
  const key = link.split("#")[1];
  const group = (data: object) =>
    request.post("/api/group", {
      headers: { Origin: baseURL! },
      data: { key, ...data },
    });
  const before = await (await group({})).json();
  expect(JSON.stringify(before)).not.toContain("Demo address");
  expect(
    before.dishes.every(
      (d: { diet: string; allergens: string[] }) =>
        d.diet === "veg" && !d.allergens.includes("peanut"),
    ),
  ).toBe(true);
  expect((await group({ action: "close" })).status()).toBe(400);
  await add.click();
  await expect(guest.getByRole("status")).toContainText("Added");
  const stale = await group({
    add: { dish: before.dishes[0].id, revision: before.revision },
  });
  expect(stale.status()).toBe(409);
  await expect(button("Place order")).toBeDisabled({ timeout: 12000 });
  await page.screenshot({ path: "test-results/host.png" });
  await button("End invite").click();
  await expect(page.getByLabel("Group invite link")).toHaveCount(0);
  expect((await group({})).status()).toBe(410);
  await button("Review updated cart").click();
  await expect(button("Place order")).toBeEnabled({ timeout: 15000 });
  await page.getByLabel("Message Genie").fill("nahi");
  await button("Send message").click();
  await expect(page.getByText(/Rok diya/)).toBeVisible();
  await guest.close();
});

test("India-time suggestions browse without starting checkout", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-27T02:30:00Z"));
  await page.goto("/");
  const idea = page.getByRole("button", { name: "Suggest a light breakfast" });
  await expect(idea).toBeEnabled();
  await page.screenshot({ path: "test-results/ideas.png" });
  await idea.click();
  await page.getByText(/Try a demo/).click();
  await expect(page.locator(".feed .genie").last()).toContainText("₹", {
    timeout: 15000,
  });
  await expect(page.getByRole("button", { name: "Place order" })).toHaveCount(
    0,
  );
  await expect(page.locator(".basket")).toHaveCount(0);
});
