create table if not exists twiggy.group_links (
 owner_id uuid primary key references twiggy.users on delete cascade,
 digest text unique not null,
 restaurant_id text not null,
 expires_at timestamptz not null
);
alter table twiggy.group_links enable row level security;
drop policy if exists host on twiggy.group_links;
create policy host on twiggy.group_links to twiggy_runtime
 using (owner_id=nullif(current_setting('twiggy.owner',true),'')::uuid)
 with check (owner_id=nullif(current_setting('twiggy.owner',true),'')::uuid);
drop policy if exists invite on twiggy.group_links;
create policy invite on twiggy.group_links for select to twiggy_runtime
 using (digest=current_setting('twiggy.invite',true) and expires_at>clock_timestamp());
grant select,insert,update,delete on twiggy.group_links to twiggy_runtime;
