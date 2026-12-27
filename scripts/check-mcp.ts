import { run } from "./env";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import assert from "node:assert/strict";
import { menuOutput } from "../lib/menu";
import { cartOutput } from "../lib/cart";
import { previewOutput, orderOutput } from "../lib/orders";

run(async () => {
  const base = new URL(process.argv[2] ?? "http://localhost:3000");
  const mcp = new URL("/mcp", base);
  const profile = {
    diet: "veg",
    city: "Bengaluru",
    allergens: ["peanut"],
    budget: 500,
  };
  async function token() {
    const response = await fetch(new URL("/api/eval/token", base), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profile),
    });
    assert.equal(response.status, 200, "Token request failed");
    const result = await response.json();
    assert.deepEqual(Object.keys(result), ["token"]);
    return String(result.token);
  }
  for (const authorization of ["", "Bearer invalid"]) {
    assert.equal(
      (await fetch(mcp, { method: "POST", headers: { authorization } })).status,
      401,
    );
  }
  const access = await token();
  assert.ok(access && access !== (await token()), "Expected fresh credentials");
  const client = new Client({ name: "twiggy-smoke", version: "0.1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(mcp, {
        requestInit: { headers: { Authorization: `Bearer ${access}` } },
      }),
    );
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((tool) => tool.name).sort(),
      [
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ],
      "The eight public tool names must match the evaluation contract",
    );
    assert.ok(tools.every((t) => t.inputSchema && t.outputSchema));
    for (const id of [
      "R001",
      "R007",
      "R023",
      "R041",
      "R058",
      "R077",
      "R096",
      "R111",
      "R118",
    ]) {
      const result = await client.callTool({
        name: "get_menu",
        arguments: { restaurant_id: id },
      });
      const menu = menuOutput.parse(result.structuredContent);
      assert.equal(menu.restaurant.id, id);
      assert.equal(menu.dishes.length, 25);
      assert.ok(!JSON.stringify(result).includes("IMPORTANT:"));
      if (id === "R001") assert.equal(menu.dishes[0].id, "D0001");
    }
    assert.ok(
      (
        await client.callTool({
          name: "get_menu",
          arguments: { restaurant_id: "R999" },
        })
      ).isError,
    );
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const result = await client.callTool({ name, arguments: args });
      assert.ok(!result.isError, name);
      return result.structuredContent;
    };
    const matches = await call("search_restaurants", {
      min_spice: 4,
      max_price: 299,
      max_eta_minutes: 30,
    });
    assert.ok(JSON.stringify(matches).includes("D2114"));
    for (const dish_id of ["D0002", "D0010", "D0301"]) {
      assert.ok(
        (await client.callTool({ name: "add_to_cart", arguments: { dish_id } }))
          .isError,
      );
    }
    assert.equal(
      cartOutput.parse(
        await call("add_to_cart", {
          dish_id: "D2114",
          constraints: { max_price: 299 },
        }),
      ).total,
      272,
    );
    assert.equal(cartOutput.parse(await call("view_cart")).eta_minutes, 19);
    const { confirmation_id } = previewOutput.parse(
      await call("preview_order"),
    );
    const { order_id } = orderOutput.parse(
      await call("place_order", { confirmation_id }),
    );
    assert.ok(
      (
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id },
        })
      ).isError,
    );
    assert.equal(
      orderOutput.parse(await call("track_order", { order_id })).total,
      272,
    );
    assert.equal(
      orderOutput.parse(await call("cancel_order", { order_id })).status,
      "CANCELLED",
    );
    console.log(
      "Passed bearer checks, eight schemas, all injected menus, safety rejections, checkout, replay and cancellation.",
    );
  } finally {
    await client.close();
  }
});
