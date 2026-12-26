alter table twiggy.carts
  add column if not exists constraints_json jsonb not null default '{}',
  add column if not exists preview_id uuid unique,
  add column if not exists preview jsonb,
  add column if not exists expires_at timestamptz;

create table if not exists twiggy.orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references twiggy.users,
  confirmation_id uuid unique not null,
  snapshot jsonb not null,
  placed_at timestamptz not null default clock_timestamp(),
  cancelled_at timestamptz,
  check (cancelled_at is null or cancelled_at < placed_at + interval '30 seconds')
);
create index if not exists orders_owner on twiggy.orders(owner_id,placed_at desc);
create table if not exists twiggy.edit_receipts (
  owner_id uuid references twiggy.users on delete cascade,
  operation_id text not null,
  request jsonb not null,
  result jsonb not null,
  primary key(owner_id,operation_id)
);
do $$
declare tbl text;
begin
  foreach tbl in array array['orders','edit_receipts'] loop
    execute format('alter table twiggy.%I enable row level security',tbl);
    execute format('drop policy if exists only_owner on twiggy.%I',tbl);
    execute format('create policy only_owner on twiggy.%I to twiggy_runtime
      using (owner_id = nullif(current_setting(''twiggy.owner'',true),'''')::uuid)
      with check (owner_id = nullif(current_setting(''twiggy.owner'',true),'''')::uuid)',tbl);
  end loop;
end $$;
grant update(revision,constraints_json,preview_id,preview,expires_at) on twiggy.carts to twiggy_runtime;
grant insert,delete on twiggy.cart_lines to twiggy_runtime;
grant select,insert on twiggy.orders,twiggy.edit_receipts to twiggy_runtime;
grant update(cancelled_at) on twiggy.orders to twiggy_runtime;
