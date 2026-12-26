-- Migrations run as the database owner. Only a restricted login inherits twiggy_runtime.
do $$
begin
  if not exists (select from pg_roles where rolname = 'twiggy_runtime') then
    create role twiggy_runtime nologin nosuperuser nobypassrls;
  end if;
end $$;

create schema if not exists twiggy;
create schema if not exists twiggy_graph;
revoke all on schema twiggy, twiggy_graph from public;
grant usage on schema twiggy, twiggy_graph to twiggy_runtime;

create table if not exists twiggy.restaurants (
  id text primary key check (id ~ '^R[0-9]{3}$'),
  name text not null, city text not null, cuisine text not null,
  description text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  rating real not null check (rating between 0 and 5),
  open_hours text not null, is_open boolean not null,
  price_band smallint not null check (price_band between 1 and 4)
);
create index if not exists restaurants_city on twiggy.restaurants (city, is_open);

create table if not exists twiggy.dishes (
  id text primary key check (id ~ '^D[0-9]{4}$'),
  restaurant_id text not null references twiggy.restaurants,
  name text not null, veg_type text not null check (veg_type in ('veg','egg','nonveg')),
  jain_friendly boolean not null check (not jain_friendly or veg_type = 'veg'),
  spice_level smallint not null check (spice_level between 0 and 5),
  allergens text[] not null,
  price_paise integer not null check (price_paise > 0),
  prep_minutes smallint not null check (prep_minutes > 0),
  rating real not null check (rating between 0 and 5)
);
create index if not exists dishes_menu on twiggy.dishes (restaurant_id, id);

create table if not exists twiggy.users (
  owner_id uuid primary key,
  kind text not null check (kind in ('web','eval')),
  created_at timestamptz not null default now()
);
create table if not exists twiggy.profiles (
  owner_id uuid primary key references twiggy.users on delete cascade,
  city text not null, address text not null, lat double precision not null, lng double precision not null,
  diet text not null check (diet in ('veg','jain','eggetarian','nonveg')),
  allergens text[] not null check (allergens <@ array['dairy','egg','gluten','peanut','shellfish','soy','tree_nut']),
  budget_paise integer not null check (budget_paise > 0),
  revision integer not null default 1
);
create table if not exists twiggy.carts (
  owner_id uuid primary key references twiggy.users on delete cascade,
  revision integer not null default 0
);
create table if not exists twiggy.cart_lines (
  owner_id uuid not null references twiggy.carts on delete cascade,
  dish_id text not null references twiggy.dishes,
  quantity integer not null check (quantity > 0),
  primary key (owner_id, dish_id)
);
create table if not exists twiggy.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references twiggy.users on delete cascade,
  thread_id uuid not null unique default gen_random_uuid()
);
create table if not exists twiggy.credentials (
  digest text primary key,
  owner_id uuid not null references twiggy.users on delete cascade,
  expires_at timestamptz not null default (now() + interval '60 minutes'),
  revoked_at timestamptz
);
create table if not exists twiggy.issuance (
  bucket text primary key,
  window_start timestamptz not null, requests integer not null
);

-- Each request sets the authenticated owner locally inside one transaction.
do $$
declare tbl text;
begin
  foreach tbl in array array['users','profiles','carts','cart_lines','conversations','credentials'] loop
    execute format('alter table twiggy.%I enable row level security', tbl);
    execute format('drop policy if exists only_owner on twiggy.%I', tbl);
    execute format('create policy only_owner on twiggy.%I to twiggy_runtime
      using (owner_id = nullif(current_setting(''twiggy.owner'', true), '''')::uuid)
      with check (owner_id = nullif(current_setting(''twiggy.owner'', true), '''')::uuid)', tbl);
  end loop;
end $$;

drop policy if exists token_lookup on twiggy.credentials;
create policy token_lookup on twiggy.credentials for select to twiggy_runtime
  using (digest = current_setting('twiggy.digest', true) and revoked_at is null and expires_at > now());

grant select (id, name, city, cuisine, lat, lng, rating, open_hours, is_open, price_band)
  on twiggy.restaurants to twiggy_runtime;
grant select on twiggy.dishes, twiggy.cart_lines to twiggy_runtime;
grant select, insert on twiggy.users, twiggy.carts, twiggy.credentials, twiggy.conversations to twiggy_runtime;
grant select, insert, update on twiggy.profiles, twiggy.issuance to twiggy_runtime;
