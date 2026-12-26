import { z } from "zod";

export const cities = ["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"] as const;
export const diets = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const allergens = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"] as const;

export const evalProfile = z.strictObject({
  city: z.enum(cities),
  diet: z.enum(diets),
  allergens: z.array(z.preprocess(value => {
    if (typeof value !== "string") return value;
    const name = value.trim().toLowerCase().replaceAll(" ", "_");
    return name === "peanuts" ? "peanut" : name === "tree_nuts" ? "tree_nut" : name;
  }, z.enum(allergens))).max(7).transform(items => [...new Set(items)]),
  budget: z.number().int().positive().max(1_000_000).default(500),
});

export const webProfile = evalProfile.extend({
  address: z.string().trim().min(3).max(180),
});
export type Profile = z.output<typeof webProfile>;
