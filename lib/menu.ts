import { z } from "zod";
import { asOwner, textParam, uuidParam, type Tx } from "./db";
import { allergens, cities, diets } from "./profile";

export class CommerceError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly order_id?: string,
  ) {
    super(message);
  }
}
export function requireRule(
  condition: unknown,
  code: string,
  message: string,
): asserts condition {
  if (!condition) throw new CommerceError(code, message);
}

const spice = z.int().min(0).max(5);
const positive = z.int().positive().max(1000000);
export const restrictions = z.strictObject({
  diet: z.enum(diets).optional(),
  allergens: z
    .array(z.enum([...allergens, "peanuts", "tree nuts", "tree_nuts"]))
    .max(12)
    .optional(),
  max_price: positive
    .optional()
    .describe("Inclusive rupees. Use 299 for under 300."),
  max_eta_minutes: positive.optional(),
  min_spice: spice.optional(),
  max_spice: spice.optional(),
  veg: z.boolean().optional().describe("True restricts to vegetarian dishes"),
});
export type Limits = z.infer<typeof restrictions>;
const filters = restrictions.extend({
  query: z.string().trim().min(1).max(100).optional(),
  cuisine: z.string().trim().min(1).max(60).optional(),
  min_rating: z.number().min(0).max(5).optional(),
});
export const searchInput = filters.extend({ city: z.enum(cities).optional() });
export const menuInput = filters.extend({
  restaurant_id: z.string().regex(/^R\d{3}$/),
});
const restaurant = z.object({
  id: z.string(),
  name: z.string(),
  city: z.enum(cities),
  cuisine: z.string(),
  is_open: z.boolean(),
  open_hours: z.string(),
  rating: z.number(),
});
const dish = z.object({
  id: z.string(),
  name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  allergens: z.array(z.enum(allergens)),
  spice_level: spice,
  price: z.int(),
  prep_minutes: z.int(),
  rating: z.number(),
});
export const item = dish.extend({ eta_minutes: z.int() });
export const menuOutput = z.object({ restaurant, dishes: z.array(item) });
export const searchOutput = z.object({
  restaurants: z.array(
    restaurant.extend({
      dishes: z.array(
        item.pick({
          id: true,
          name: true,
          price: true,
          eta_minutes: true,
          spice_level: true,
          rating: true,
        }),
      ),
    }),
  ),
});

export const buyerSchema = z.object({
  city: z.enum(cities),
  lat: z.number(),
  lng: z.number(),
  address: z.string(),
  revision: z.int(),
  diet: z.enum(diets),
  allergens: z.array(z.enum(allergens)),
  budget: z.int(),
});
export type Buyer = z.infer<typeof buyerSchema>;
export async function buyer(tx: Tx, owner: string) {
  const [row] =
    await tx`select city,lat,lng,address,revision,diet,allergens,budget_paise/100 budget
    from twiggy.profiles where owner_id=${uuidParam(tx, owner)}`;
  return buyerSchema.parse(row);
}

type Point = Pick<Buyer, "lat" | "lng">;
export function travel(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((a.lat - b.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((a.lng - b.lng) * rad) / 2) ** 2;
  return Math.ceil(6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h))) * 3);
}

export function narrow(a: Limits, b: Limits): Limits {
  const order = ["jain", "veg", "eggetarian", "nonveg"];
  const diet = order.find(
    (d) => d === a.diet || d === b.diet || (d === "veg" && (a.veg || b.veg)),
  );
  const excluded = [
    ...new Set(
      [...(a.allergens ?? []), ...(b.allergens ?? [])].map((x) =>
        x === "peanuts"
          ? "peanut"
          : x === "tree nuts" || x === "tree_nuts"
            ? "tree_nut"
            : x,
      ),
    ),
  ];
  return restrictions.parse({
    diet: diet ?? "nonveg",
    allergens: excluded,
    min_spice: Math.max(a.min_spice ?? 0, b.min_spice ?? 0),
    max_spice: Math.min(a.max_spice ?? 5, b.max_spice ?? 5),
    max_price: Math.min(a.max_price ?? 1000000, b.max_price ?? 1000000),
    max_eta_minutes: Math.min(
      a.max_eta_minutes ?? 1000000,
      b.max_eta_minutes ?? 1000000,
    ),
  });
}
export function effective(p: Buyer, l: Limits) {
  return narrow(
    { diet: p.diet, allergens: p.allergens, max_price: p.budget },
    l,
  );
}
export function violation(d: z.infer<typeof item>, l: Limits) {
  if (
    d.allergens.some((a) => l.allergens?.includes(a)) ||
    (d.veg_type === "egg" && l.allergens?.includes("egg"))
  )
    return "ALLERGEN";
  if (
    (l.diet === "jain" && !d.jain_friendly) ||
    (["veg", "jain"].includes(l.diet ?? "") && d.veg_type !== "veg") ||
    (l.diet === "eggetarian" && d.veg_type === "nonveg")
  )
    return "DIET";
  if (d.spice_level < (l.min_spice ?? 0) || d.spice_level > (l.max_spice ?? 5))
    return "SPICE";
  if (d.eta_minutes > (l.max_eta_minutes ?? Infinity)) return "ETA";
}

// Explicit column list keeps restaurant descriptions outside the tool boundary.
export async function catalogue(
  tx: Tx,
  p: Buyer,
  scope: { ids: string[] } | { restaurant: string } | { city: string },
) {
  const where =
    "ids" in scope
      ? tx`d.id in ${tx(scope.ids.map((id) => textParam(tx, id)))}`
      : "restaurant" in scope
        ? tx`r.id=${textParam(tx, scope.restaurant)}`
        : tx`r.city=${textParam(tx, scope.city)} and r.is_open`;
  const rows =
    await tx`select r.id rid,r.name rname,r.rating rr,r.city,r.cuisine,r.is_open,r.open_hours,r.lat,r.lng,
    d.id,d.name,d.veg_type,d.jain_friendly,d.allergens,d.spice_level,d.price_paise/100 price,d.prep_minutes,d.rating
    from twiggy.restaurants r join twiggy.dishes d on d.restaurant_id=r.id where ${where} order by r.id,d.id`;
  return rows.map((r) => ({
    restaurant: restaurant.parse({
      ...r,
      id: r.rid,
      name: r.rname,
      rating: r.rr,
    }),
    dish: item.parse({
      ...r,
      eta_minutes: r.prep_minutes + travel(p, { lat: r.lat, lng: r.lng }),
    }),
  }));
}
type Filter = z.infer<typeof filters>;
function matches(
  row: Awaited<ReturnType<typeof catalogue>>[number],
  f: Filter,
  l: Limits,
) {
  const { restaurant: r, dish: d } = row;
  return (
    r.rating >= (f.min_rating ?? 0) &&
    r.cuisine.toLowerCase().includes(f.cuisine?.toLowerCase() ?? "") &&
    [r.name, r.cuisine, d.name].some((s) =>
      s.toLowerCase().includes(f.query?.toLowerCase() ?? ""),
    ) &&
    !violation(d, l) &&
    d.price <= (l.max_price ?? Infinity)
  );
}
export function search(owner: string, f: z.infer<typeof searchInput>) {
  return asOwner(owner, async (tx) => {
    const p = await buyer(tx, owner);
    requireRule(
      !f.city || f.city === p.city,
      "CITY",
      "Search in your delivery city.",
    );
    const l = effective(p, f);
    const groups = new Map<
      string,
      z.infer<typeof searchOutput>["restaurants"][number]
    >();
    for (const row of await catalogue(tx, p, { city: p.city })) {
      if (!matches(row, f, l)) continue;
      const r = row.restaurant;
      if (!groups.has(r.id)) groups.set(r.id, { ...r, dishes: [] });
      groups.get(r.id)!.dishes.push(row.dish);
    }
    return searchOutput.parse({
      restaurants: [...groups.values()].sort(
        (a, b) => b.rating - a.rating || a.id.localeCompare(b.id),
      ),
    });
  });
}
export function getMenu(owner: string, f: z.infer<typeof menuInput>) {
  return asOwner(owner, async (tx) => {
    const p = await buyer(tx, owner);
    const rows = await catalogue(tx, p, { restaurant: f.restaurant_id });
    requireRule(rows.length, "NOT_FOUND", "Unknown restaurant.");
    const l = effective(p, f);
    return menuOutput.parse({
      restaurant: rows[0].restaurant,
      dishes: rows
        .filter((r) => Object.keys(f).length === 1 || matches(r, f, l))
        .map((r) => r.dish),
    });
  });
}
