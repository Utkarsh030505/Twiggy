import { it, expect } from "vitest";
import { simulate, placeInput } from "../lib/orders";
import { editInput } from "../lib/cart";
import { narrow, violation, travel } from "../lib/menu";
import { evalProfile } from "../lib/profile";

const dish = {
  id: "D0001",
  name: "demo",
  veg_type: "veg",
  allergens: [],
  spice_level: 4,
  jain_friendly: false,
  price: 100,
  rating: 4,
  prep_minutes: 12,
  eta_minutes: 19,
} as const;
it.each([
  ["veg", "nonveg", "DIET"],
  ["veg", "egg", "DIET"],
  ["jain", "veg", "DIET"],
  ["eggetarian", "egg", undefined],
  ["eggetarian", "nonveg", "DIET"],
  ["nonveg", "nonveg", undefined],
] as const)("checks %s against %s", (diet, veg_type, expected) => {
  expect(violation({ ...dish, veg_type, allergens: [] }, { diet })).toBe(
    expected,
  );
});
it("retains restrictions across edits", () => {
  const l = narrow(
    { diet: "jain", max_price: 299, allergens: ["peanut"] },
    { diet: "nonveg", allergens: ["tree nuts"], max_price: 500 },
  );
  expect(l).toMatchObject({
    diet: "jain",
    max_price: 299,
    allergens: ["peanut", "tree_nut"],
  });
  expect(
    violation({ ...dish, jain_friendly: true, allergens: ["tree_nut"] }, l),
  ).toBe("ALLERGEN");
  expect(
    violation({ ...dish, jain_friendly: true, allergens: [] }, l),
  ).toBeUndefined();
  expect(
    evalProfile.parse({
      diet: "veg",
      city: "Delhi",
      allergens: ["Peanuts", "peanut"],
    }).allergens,
  ).toEqual(["peanut"]);
});
it("rejects invalid inputs before writes", () => {
  for (const quantity of [-1, 0, 0.5, 101])
    expect(editInput.safeParse({ dish_id: "D0001", quantity }).success).toBe(
      false,
    );
  expect(placeInput.safeParse({}).success).toBe(false);
  expect(placeInput.safeParse({ confirmation_id: "yes" }).success).toBe(false);
});
it("rounds travel up", () => {
  expect(travel({ lat: 0, lng: 0 }, { lat: 0, lng: 0.01 })).toBe(4);
});
it.each([
  [0, "PLACED"],
  [15, "ACCEPTED"],
  [30, "PREPARING"],
  [60, "OUT_FOR_DELIVERY"],
  [90, "DELIVERED"],
] as const)("advances at %s seconds", (seconds, status) => {
  const state = simulate(new Date(0), new Date(seconds * 1000));
  expect(state.status).toBe(status);
  expect(state.can_cancel).toBe(seconds < 30);
});
it("freezes a cancellation before preparation", () => {
  const state = simulate(new Date(0), new Date(90000), new Date(29999));
  expect(state.status).toBe("CANCELLED");
  expect(state.timeline.map((e) => e.status)).toEqual([
    "PLACED",
    "ACCEPTED",
    "CANCELLED",
  ]);
});
