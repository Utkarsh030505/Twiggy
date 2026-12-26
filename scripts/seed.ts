import { run } from "./env";
import { readFile } from "node:fs/promises";
import postgres from "postgres";
import { z } from "zod";
import { required } from "../lib/db";
import { databaseConfig } from "../lib/database-config";
import { allergens, cities } from "../lib/profile";

const rating = z.number().min(0).max(5);
const restaurant = z.strictObject({
  id: z.string().regex(/^R\d{3}$/), name: z.string().min(1), city: z.enum(cities),
  cuisine: z.string(), description: z.string(), lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180), rating, open_hours: z.string(),
  is_open: z.boolean(), price_band: z.int().min(1).max(4),
});
const dish = z.strictObject({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: restaurant.shape.id,
  name: z.string().min(1), veg_type: z.enum(["veg","egg","nonveg"]),
  jain_friendly: z.boolean(), spice_level: z.int().min(0).max(5),
  allergens: z.array(z.enum(allergens)), price: z.int().positive(),
  prep_minutes: z.int().positive(), rating,
});

async function load(name: string) {
  return JSON.parse(await readFile(`twiggy_genie_v1/${name}.json`, "utf8"));
}

run(async () => {
  const restaurants = z.array(restaurant).length(120).parse(await load("restaurants"));
  const dishes = z.array(dish).length(3000).parse(await load("dishes"));
  if (new Set(restaurants.map(r => r.id)).size !== 120 ||
      new Set(dishes.map(d => d.id)).size !== 3000 ||
      cities.some(city => restaurants.filter(r => r.city === city).length !== 20) ||
      restaurants.some(r => dishes.filter(d => d.restaurant_id === r.id).length !== 25)) {
    throw new Error("Duplicate IDs or incomplete city/menu coverage");
  }

  const { connectionString, ssl } = databaseConfig(required("MIGRATION_DATABASE_URL"), "migration");
  const sql = postgres(connectionString, { ssl, max: 1 });
  try {
    await sql.begin(async tx => {
      await tx`select pg_advisory_xact_lock(825401)`;
      await tx`insert into twiggy.restaurants ${tx(restaurants)}
        on conflict (id) do update set name=excluded.name, city=excluded.city,
          cuisine=excluded.cuisine, description=excluded.description, lat=excluded.lat, lng=excluded.lng,
          rating=excluded.rating, open_hours=excluded.open_hours, is_open=excluded.is_open,
          price_band=excluded.price_band`;
      // Import arrays through PostgreSQL's typed JSON conversion, preserving empty lists.
      await tx`insert into twiggy.dishes
        select id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens,
               price * 100, prep_minutes, rating
        from jsonb_to_recordset(${tx.json(dishes)}) as d(id text, restaurant_id text,
          name text, veg_type text, jain_friendly boolean, spice_level smallint,
          allergens text[], price integer, prep_minutes smallint, rating real)
        on conflict (id) do update set restaurant_id=excluded.restaurant_id, name=excluded.name,
          veg_type=excluded.veg_type, jain_friendly=excluded.jain_friendly,
          spice_level=excluded.spice_level, allergens=excluded.allergens,
          price_paise=excluded.price_paise, prep_minutes=excluded.prep_minutes, rating=excluded.rating`;
      const [counts] = await tx`select (select count(*)::int from twiggy.restaurants) as restaurants,
        count(*)::int as dishes, count(*) filter (where spice_level=0)::int as mild from twiggy.dishes`;
      if (counts.restaurants !== 120 || counts.dishes !== 3000 || counts.mild !== 430) {
        throw new Error("Unexpected catalogue totals. Transaction rolled back.");
      }
      console.log("Verified catalogue", counts);
    });
  } finally { await sql.end(); }
});
