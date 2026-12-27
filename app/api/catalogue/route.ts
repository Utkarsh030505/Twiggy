import { cities } from "../../../lib/profile";
import { catalogue } from "../../../lib/menu";
import { db } from "../../../lib/db";
import { z } from "zod";

export async function GET(request: Request) {
  const city = z
    .enum(cities)
    .safeParse(new URL(request.url).searchParams.get("city"));
  if (!city.success)
    return Response.json({ error: "Choose a city" }, { status: 400 });
  try {
    const groups = await db().begin(async (tx) => {
      const [point] =
        await tx`select avg(lat) lat,avg(lng) lng from twiggy.restaurants where city=${city.data}`;
      const rows = await catalogue(
        tx,
        {
          city: city.data,
          lat: point.lat,
          lng: point.lng,
          diet: "nonveg",
          allergens: [],
          address: "",
          revision: 0,
          budget: 1000000,
        },
        { city: city.data },
      );
      const result = new Map<
        string,
        (typeof rows)[number]["restaurant"] & {
          dishes: (typeof rows)[number]["dish"][];
        }
      >();
      for (const { restaurant: r, dish } of rows) {
        if (!result.has(r.id)) result.set(r.id, { ...r, dishes: [] });
        result.get(r.id)!.dishes.push(dish);
      }
      return [...result.values()];
    });
    return Response.json(groups, {
      headers: { "Cache-Control": "public,max-age=60" },
    });
  } catch {
    return Response.json({ error: "Menu unavailable" }, { status: 503 });
  }
}
