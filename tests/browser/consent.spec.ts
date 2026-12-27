import { test, expect } from "@playwright/test";

test("a large order needs two independent replies and stale decisions fail", async ({
  request,
}) => {
  const response = await request.post("/api/eval/token", {
    data: { city: "Pune", diet: "veg", allergens: [], budget: 3000 },
  });
  const { token } = await response.json();
  const headers = { authorization: "Bearer " + token };
  const initial = await request.get("/api/genie", { headers });
  const events = (body: string) =>
    body
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line));
  let state = events(await initial.text()).find((e) => e.state).state;
  const turn = async (text: string, edit?: object) => {
    const data = {
      conversation: state.conversation,
      version: state.version,
      reply: crypto.randomUUID(),
      interrupt: state.interrupt,
      text,
      edit,
    };
    const result = await request.post("/api/genie", { data, headers });
    const log = events(await result.text());
    state = log.find((e) => e.state).state;
    return { log, data };
  };
  await turn("Add item", { dish_id: "D0559", quantity: 21 });
  await turn("Checkout");
  expect(state.decision.reason).toBe("amount");
  const amount = await turn("yes");
  expect(state.decision.reason).toBe("approve");
  expect(amount.log.some((e) => e.order)).toBe(false);
  const replay = await request.post("/api/genie", {
    data: amount.data,
    headers,
  });
  expect(events(await replay.text()).some((e) => e.error)).toBe(true);
  const rejected = await turn("no");
  expect(rejected.log.some((e) => e.order)).toBe(false);
  expect(state.interrupt).toBeNull();
  await turn("Checkout");
  await turn("yes");
  const placed = await turn("yes");
  expect(placed.log.filter((e) => e.order)).toHaveLength(1);
  expect(placed.log.find((e) => e.order).order.total).toBe(2100);
});

test("unavailable chicken biryani cannot match a restaurant name plus another dish", async ({
  request,
}) => {
  const profile = { city: "Delhi", diet: "nonveg", budget: 500, allergens: [] };
  const r = await request.post("/api/eval/token", { data: profile });
  const headers = { authorization: "Bearer " + (await r.json()).token };
  const initial = await request.get("/api/genie", { headers });
  const events = (body: string) =>
    body
      .trim()
      .split("\n")
      .map((s) => JSON.parse(s));
  const { conversation, version, interrupt } = events(
    await initial.text(),
  ).find((e) => e.state).state;
  const reply = await request.post("/api/genie", {
    headers,
    data: {
      conversation,
      version,
      interrupt,
      reply: crypto.randomUUID(),
      text: "chicken biryani for two",
    },
  });
  const log = events(await reply.text());
  expect(log.some((e) => e.tool === "add_to_cart")).toBe(false);
  expect(log.find((e) => e.state).state.messages.at(-1).text).toContain(
    "couldn’t find a matching dish",
  );
});
