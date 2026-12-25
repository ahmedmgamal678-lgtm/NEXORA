create table app_settings (
  key text primary key,
  value jsonb not null,
  updated_by int references users,
  updated_at timestamptz not null default now()
);
insert into app_settings(key,value) values
 ('company', '{"name":"NEXORA","tagline":"Beyond Ideas. Building the Future.","email":"","phone":"","address":"","currency":"EGP","timezone":"Africa/Cairo"}'::jsonb),
 ('preferences', '{"date_format":"DD/MM/YYYY","week_starts":"Saturday"}'::jsonb)
on conflict (key) do nothing;
create index if not exists audit_logs_user_at_idx on audit_logs(user_id,at desc);
