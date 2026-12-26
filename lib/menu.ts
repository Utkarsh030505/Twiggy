import { z } from "zod";
import { asOwner } from "./db";
import { allergens, cities } from "./profile";

export const menuInput = z.strictObject({ restaurant_id: z.string().regex(/^R\d{3}$/) });
export const menuOutput = z.object({
  restaurant: z.object({
    id: z.string(), name: z.string(), city: z.enum(cities),
    cuisine: z.string(), is_open: z.boolean(), open_hours: z.string(), rating: z.number(),
  }),
  dishes: z.array(z.object({
    id: z.string(), name: z.string(), veg_type: z.enum(["veg","egg","nonveg"]),
    jain_friendly: z.boolean(), allergens: z.array(z.enum(allergens)),
    spice_level: z.number().int().min(0).max(5), price: z.number().int(),
    prep_minutes: z.number().int(), rating: z.number(),
  })),
});

// Read-only catalogue. Never interpolate untrusted restaurant descriptions into tool results.
export async function getMenu(owner: string, id: string) {
  return asOwner(owner, async tx => {
    const [restaurant] = await tx`select id,name,city,cuisine,is_open,open_hours,rating
      from twiggy.restaurants where id=${id}`;
    if (!restaurant) return null;
    const dishes = await tx`select id,name,veg_type,jain_friendly,allergens,spice_level,
      price_paise/100 price,prep_minutes,rating from twiggy.dishes where restaurant_id=${id} order by id`;
    return menuOutput.parse({ restaurant, dishes });
  });
}
