import { expect, it } from "vitest";
import { explicit } from "../lib/genie/intent";
import { approval, matchesQuery } from "../lib/genie/graph";
it.each([
  "yes, but make it two",
  "is that a yes?",
  "no",
  "yes and cancel",
  "please approve everything",
])("refuses ambiguous consent %s", (text) =>
  expect(approval(text)).toBe(false),
);
it("keeps explicit restrictions", () => {
  expect(
    explicit("Jain spicy under ₹300 in 30 minutes, no peanuts"),
  ).toMatchObject({
    min_spice: 4,
    diet: "jain",
    max_price: 299,
    max_eta_minutes: 30,
    allergens: ["peanut"],
  });
});

it("binds a named approval to its stage", () => {
  expect(approval("confirm cancellation", "approve")).toBe(false);
  expect(approval("confirm amount", "approve")).toBe(false);
  expect(approval("place order", "cancel")).toBe(false);
  expect(approval("yes", "question")).toBe(false);
  expect(approval("confirm amount", "amount")).toBe(true);
});

it("does not combine a chicken roll with a biryani restaurant name", () => {
  expect(
    matchesQuery(
      "chicken biryani",
      "Chicken Kathi Roll",
      "Biryani Express",
      "Street Food",
    ),
  ).toBe(false);
  expect(
    matchesQuery(
      "chicken biryani",
      "Hyderabadi Chicken Biryani",
      "Kitchen",
      "Biryani",
    ),
  ).toBe(true);
});
