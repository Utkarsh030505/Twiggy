import { expect, it } from "vitest";
import {
  explicit,
  normalize,
  simple,
  quantityAnswer,
} from "../lib/genie/intent";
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

it.each([
  "Make it two.",
  "YES, but make it two!",
  "make that 2",
  "please make it two",
  "Make it two, please.",
])("recognizes a quantity edit without inferring a dish: %s", (text) => {
  expect(simple(text)).toEqual({ action: "set", quantity: 2 });
});
it.each([
  "Something nice",
  "anything",
  "???",
  "do it",
  "make it 0",
  "make it 101",
  "not sure",
  "order something",
])("asks for a repeat instead of choosing food: %s", (text) => {
  expect(simple(text)).toMatchObject({
    action: "clarify",
    question: expect.stringMatching(/repeat/i),
  });
});
it("only accepts a whole and bounded quantity", () => {
  expect(quantityAnswer("three.")).toBe(3);
  expect(quantityAnswer("100")).toBe(100);
  for (const text of ["-1", "0", "101", "2.5", "one or two", "2 and approve"])
    expect(quantityAnswer(text)).toBeUndefined();
});
it("rejects an ungrounded model order while retaining explicit safety limits", () => {
  expect(normalize({ action: "order" }, "something, no peanuts")).toMatchObject(
    { action: "clarify", limits: { allergens: ["peanut"] } },
  );
});
