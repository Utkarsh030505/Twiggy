create table if not exists twiggy.sessions(
 owner_id uuid primary key references twiggy.users on delete cascade,
 id uuid unique default gen_random_uuid() not null,
 thread_id uuid unique default gen_random_uuid() not null,
 version int not null default 0,
 replies uuid[] not null default '{}',
 busy_until timestamptz,
 updated_at timestamptz not null default now()
);
alter table twiggy.sessions enable row level security;
drop policy if exists only_owner on twiggy.sessions;
create policy only_owner on twiggy.sessions to twiggy_runtime
 using(owner_id=nullif(current_setting('twiggy.owner',true),'')::uuid)
 with check(owner_id=nullif(current_setting('twiggy.owner',true),'')::uuid);
grant select,insert,update on twiggy.sessions to twiggy_runtime;
create table if not exists twiggy.model_usage (
 requested_at timestamptz default clock_timestamp() not null
);
create index if not exists model_usage_time on twiggy.model_usage(requested_at);
grant select,insert on twiggy.model_usage to twiggy_runtime;
