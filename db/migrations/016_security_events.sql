create table if not exists security_events (
  id bigserial primary key,
  staff_user_id int references users(id) on delete set null,
  event text not null check(event in ('login','logout','account_setup','password_changed')),
  ip_address text,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists security_events_created_idx on security_events(created_at desc);
create index if not exists security_events_user_created_idx on security_events(staff_user_id, created_at desc);
