import { createHash, randomBytes, randomUUID } from "node:crypto";
import { asOwner, db, textParam, type Tx } from "./db";
import { webProfile, type Profile, type evalProfile } from "./profile";
import type { z } from "zod";

const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function account(tx: Tx, owner: string, kind: "web" | "eval") {
  await tx`insert into twiggy.users (owner_id, kind) values (${owner}, ${kind}) on conflict do nothing`;
  await tx`insert into twiggy.carts (owner_id) values (${owner}) on conflict do nothing`;
}

async function writeProfile(tx: Tx, owner: string, p: Profile) {
  const [point] = await tx`select avg(lat) lat, avg(lng) lng from twiggy.restaurants where city = ${p.city}`;
  if (point.lat === null) throw new Error("Catalogue has not been seeded");
  await tx`insert into twiggy.profiles (owner_id,city,address,lat,lng,diet,allergens,budget_paise)
    values (${owner}, ${p.city}, ${p.address}, ${point.lat}, ${point.lng}, ${p.diet},
      array(select jsonb_array_elements_text(${tx.json(p.allergens)})), ${p.budget * 100})
    on conflict (owner_id) do update set city=excluded.city, address=excluded.address,
      lat=excluded.lat, lng=excluded.lng, diet=excluded.diet, allergens=excluded.allergens,
      budget_paise=excluded.budget_paise, revision=twiggy.profiles.revision+1`;
}

export async function saveProfile(owner: string, input: Profile) {
  const p = webProfile.parse(input);
  await asOwner(owner, async tx => {
    await account(tx, owner, "web");
    await writeProfile(tx, owner, p);
  });
}

export async function readProfile(owner: string): Promise<Profile | null> {
  return asOwner(owner, async tx => {
    const [row] = await tx`select city,address,diet,allergens,budget_paise/100 budget
      from twiggy.profiles where owner_id=${owner}`;
    return row ? webProfile.parse(row) : null;
  });
}

export async function issueEvaluationToken(input: z.output<typeof evalProfile>, source: string) {
  const owner = randomUUID();
  const token = randomBytes(32).toString("base64url");
  return asOwner(owner, async tx => {
    // Keep issuance bounded within a project minute, including across instances.
    const [bucket] = await tx`insert into twiggy.issuance as i (bucket, window_start, requests)
      values (${digest(source)},date_trunc('minute',now()),1)
      on conflict (bucket) do update set window_start=excluded.window_start,
        requests=case when i.window_start=excluded.window_start then i.requests+1 else 1 end
      returning requests`;
    if (bucket.requests > 120) return null;
    await account(tx, owner, "eval");
    await writeProfile(tx, owner, { ...input, address: `${input.city} demo delivery point` });
    await tx`insert into twiggy.credentials (digest,owner_id) values (${digest(token)},${owner})`;
    return token;
  });
}

export async function authenticateBearer(header: string | null): Promise<string | null> {
  const token = header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) return null;
  const hash = digest(token);
  return db().begin(async tx => {
    await tx`select set_config('twiggy.digest', ${textParam(tx, hash)}, true)`;
    const [row] = await tx`select owner_id from twiggy.credentials
      where digest=${textParam(tx, hash)} and expires_at>now() and revoked_at is null`;
    return row?.owner_id ?? null;
  });
}
