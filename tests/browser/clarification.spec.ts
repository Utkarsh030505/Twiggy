import { expect, test, type APIRequestContext } from "@playwright/test";

test("a missing dish survives reload and produces a two-item preview once", async ({
  page,
}) => {
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(button("Open Genie")).toBeEnabled({ timeout: 15000 });
  await page.getByLabel("Ask Genie", { exact: true }).fill("Make it two.");
  await button("Open Genie").click();
  await page.getByText(/Try a demo/).click();
  await expect(
    page.getByText("Which dish should I make two?", { exact: true }),
  ).toBeVisible({ timeout: 15000 });
  await page.reload();
  await button("Continue chat").click();
  await page.getByLabel("Message Genie").fill("Pav Bhaji.");
  await button("Send message").click();
  await expect(page.getByText(/2 × Pav Bhaji.*Place this order/)).toBeVisible({
    timeout: 10000,
  });
  await expect(button("Place order")).toBeEnabled();
  await expect(
    page.getByText(/Which dish should I change|Order placed for/),
  ).toHaveCount(0);
});

async function chat(request: APIRequestContext, budget = 2000) {
  const response = await request.post("/api/eval/token", {
    data: { city: "Bengaluru", diet: "veg", allergens: ["peanut"], budget },
  });
  const { token } = await response.json();
  const headers = { authorization: "Bearer " + token };
  const parse = (body: string) =>
    body
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  let state = parse(
    await (await request.get("/api/genie", { headers })).text(),
  ).find((e) => e.state).state;
  return async (text: string, edit?: object) => {
    const data = {
      text,
      edit,
      conversation: state.conversation,
      interrupt: state.interrupt,
      version: state.version,
      reply: crypto.randomUUID(),
    };
    const log = parse(
      await (await request.post("/api/genie", { data, headers })).text(),
    );
    expect(
      log.some(
        (e) => e.error || e.order || e.modelRequest || e.tool === "place_order",
      ),
    ).toBe(false);
    state = log.find((e) => e.state).state;
    const tools: string[] = log.filter((e) => e.tool).map((e) => e.tool);
    if (state.decision?.reason === "question")
      expect(tools).not.toContain("add_to_cart");
    return {
      decision: state.decision,
      tools,
      message: state.messages.at(-1).text,
      cart: log.filter((e) => e.cart).at(-1)?.cart,
    };
  };
}

test("vague replies never select a dish or erase the requested count", async ({
  request,
}) => {
  const turn = await chat(request);
  expect((await turn("Something nice")).message).toMatch(/repeat/i);
  expect((await turn("Make it two")).decision.reason).toBe("question");
  for (const answer of ["not sure", "yes", "South Indian", "Chicken Biryani"]) {
    const result = await turn(answer);
    expect(result.message).toMatch(/repeat/i);
    expect(result.tools).not.toContain("add_to_cart");
  }
  const result = await turn("Pav Bhaji");
  expect(result.decision.reason).toBe("approve");
  expect(result.message).toMatch(/2 × Pav Bhaji/);
  expect(result.tools.filter((t) => t === "add_to_cart")).toHaveLength(1);
  await turn("no");
  expect((await turn("show cart")).cart.items).toMatchObject([
    { name: "Pav Bhaji", quantity: 2 },
  ]);
});

test("a multi-line edit changes just the named item and a missing count resumes", async ({
  request,
}) => {
  const turn = await chat(request);
  await turn("Add", { dish_id: "D0001" });
  await turn("Add", { dish_id: "D0005" });
  expect((await turn("make it two")).decision.reason).toBe("question");
  expect((await turn("maybe")).message).toMatch(/repeat/i);
  const result = await turn("Idli Sambar.");
  expect(result.decision.reason).toBe("approve");
  expect(result.message).toContain("2 × Idli Sambar");
  expect(result.message).toContain("1 × Mysore Masala Dosa");
  expect((await turn("change quantity")).decision.reason).toBe("question");
  expect((await turn("Idli Sambar")).message).toMatch(/How many/);
  expect((await turn("3")).message).toContain("3 × Idli Sambar");
  expect((await turn("yes, but make it two.")).decision.reason).toBe(
    "question",
  );
  expect((await turn("Idli Sambar")).message).toContain("2 × Idli Sambar");
});

test("no silent quantity reduction when two portions exceed the budget", async ({
  request,
}) => {
  const turn = await chat(request, 200);
  await turn("make it two");
  const result = await turn("Pav Bhaji");
  expect(result.message).toMatch(/budget|limits/i);
  expect((await turn("show cart")).cart.items).toEqual([]);
});
