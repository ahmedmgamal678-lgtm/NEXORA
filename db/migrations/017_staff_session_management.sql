alter table sessions add column if not exists id bigserial;
alter table sessions add column if not exists created_at timestamptz not null default now();
alter table sessions add column if not exists last_seen_at timestamptz not null default now();
alter table sessions add column if not exists ip_address text;
alter table sessions add column if not exists user_agent text;
alter table sessions add column if not exists device_label text;
create unique index if not exists sessions_id_uidx on sessions(id);
create index if not exists sessions_user_last_seen_idx on sessions(user_id,last_seen_at desc);
