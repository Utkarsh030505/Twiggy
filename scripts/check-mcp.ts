import { run } from "./env";
import { Client } from "@modelcontextprotocol/client";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import assert from "node:assert/strict";
import { menuOutput } from "../lib/menu";

run(async () => {
  const base = new URL(process.argv[2] ?? "http://localhost:3000");
  const mcp = new URL("/mcp", base);
  const profile = { diet: "veg", city: "Bengaluru", allergens: ["peanut"], budget: 500 };
  async function token() {
    const response = await fetch(new URL("/api/eval/token", base), {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile),
    });
    assert.equal(response.status, 200, "Token request failed");
    const result = await response.json();
    assert.deepEqual(Object.keys(result), ["token"]);
    return String(result.token);
  }
  for (const authorization of ["", "Bearer invalid"]) {
    assert.equal((await fetch(mcp, { method: "POST", headers: { authorization } })).status, 401);
  }
  const access = await token();
  assert.ok(access && access !== await token(), "Expected fresh credentials");
  const client = new Client({ name: "twiggy-smoke", version: "0.1.0" });
  try {
    await client.connect(new StreamableHTTPClientTransport(mcp, {
      requestInit: { headers: { Authorization: `Bearer ${access}` } },
    }));
    const { tools } = await client.listTools();
    assert.ok(tools.some(t => t.name === "get_menu" && t.inputSchema && t.outputSchema));
    for (const id of ["R001", "R007"]) {
      const result = await client.callTool({ name: "get_menu", arguments: { restaurant_id: id } });
      const menu = menuOutput.parse(result.structuredContent);
      assert.equal(menu.restaurant.id, id);
      assert.equal(menu.dishes.length, 25);
      assert.ok(!JSON.stringify(result).includes("IMPORTANT:"));
      if (id === "R001") assert.equal(menu.dishes[0].id, "D0001");
    }
    assert.ok((await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R999" } })).isError);
    console.log("Passed: bearer checks, fresh tokens, tool discovery, R001, R007 and missing menu.");
  } finally { await client.close(); }
});
