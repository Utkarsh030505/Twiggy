import { expect, it } from "vitest";
import { translateRequest } from "../lib/genie/hinglish";
import { approval, matchesQuery } from "../lib/genie/graph";
import { explicit } from "../lib/genie/intent";
import { mealIdea } from "../lib/meal";

it("keeps Hinglish budget, spice, diet and allergy restrictions", () => {
  expect(
    explicit(
      translateRequest(
        "300 rupaye ke andar kuch teekha veg chahiye, moongfali nahi, 30 min",
      ),
    ),
  ).toMatchObject({
    max_price: 299,
    min_spice: 4,
    diet: "veg",
    allergens: ["peanut"],
    max_eta_minutes: 30,
  });
});
it("matches a restaurant only when named in full", () => {
  expect(
    matchesQuery("dosa", "Gulab Jamun", "Dosa Junction 7", "Desserts"),
  ).toBe(false);
  expect(
    matchesQuery(
      "dosa junction 7",
      "Gulab Jamun",
      "Dosa Junction 7",
      "Desserts",
    ),
  ).toBe(true);
});
it("requires an unqualified approval", () => {
  expect(approval(translateRequest("haan ji"))).toBe(true);
  expect(approval(translateRequest("haan, do kar do"))).toBe(false);
  expect(translateRequest("haan, do kar do")).toBe("make it 2");
  expect(translateRequest("nahi")).toBe("no");
});
it.each([
  [0, "breakfast"],
  [6, "lunch"],
  [11, "evening"],
  [15, "dinner"],
  [19, "late-night"],
] as const)("uses Indian meal time at %i UTC", (h, word) => {
  expect(mealIdea(new Date(Date.UTC(2026, 11, 27, h)))).toContain(word);
});
