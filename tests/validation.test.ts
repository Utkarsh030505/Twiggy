import { describe, expect, it } from "vitest";
import { diets, evalProfile, webProfile } from "../lib/profile";
import { menuInput } from "../lib/menu";
import { authenticateBearer } from "../lib/identity";
import { POST } from "../app/api/eval/token/route";
import { sameOrigin } from "../lib/origin";

const base = { city: "Bengaluru", allergens: ["peanut"], diet: "veg" };
describe("Profile boundary", () => {
  it.each([
    ["http://127.0.0.1:3585", true],
    ["http://127.0.0.1:9000", false],
    ["http://other.example", false],
    ["null", false],
  ] as const)("checks browser origin %s against the incoming host", (origin, allowed) => {
    const req = new Request("http://localhost:3585/api/profile", {
      headers: { origin, host: "127.0.0.1:3585" },
    });
    expect(sameOrigin(req)).toBe(allowed);
  });
  it.each(diets)("accepts %s and supplies the documented default budget", diet => {
    expect(evalProfile.parse({ ...base, diet })).toEqual({ ...base, diet, budget: 500 });
  });
  it.each([{ city: "Unknown" }, { allergens: ["unknown"] }, { owner_id: "another-user" },
    { diet: "vegan" }, { budget: -1 }, { budget: 5.3 }, { budget: "500" }])("rejects %o", change => {
    expect(evalProfile.safeParse({ ...base, ...change }).success).toBe(false);
  });
  it("requires a non-blank address from web users", () => {
    expect(webProfile.safeParse({ ...base, address: "  " }).success).toBe(false);
    expect(webProfile.parse({ ...base, address: " demo " }).address).toBe("demo");
  });
  it("rejects identity fields in the menu request", () => {
    expect(menuInput.safeParse({ restaurant_id: "R001", user_id: "x" }).success).toBe(false);
  });
  it("rejects missing and malformed credentials without a database call", async () => {
    for (const header of [null, "Basic dummy", "Bearer invalid"]) expect(await authenticateBearer(header)).toBeNull();
  });
  it.each([["text/plain", "{}", 415], ["application/json", "{", 400],
    ["application/json", "{}", 400], ["application/json", " ".repeat(4097), 413]] as const)(
    "rejects invalid evaluation requests for %s", async (type, body, expected) => {
      const result = await POST(new Request("http://localhost/api/eval/token", {
        method: "POST", headers: { "content-type": type }, body,
      }));
      expect(result.status).toBe(expected);
    });
});
