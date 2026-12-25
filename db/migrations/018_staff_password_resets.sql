create table if not exists staff_password_resets (
  token_hash text primary key,
  user_id int not null references users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists staff_password_resets_user_idx on staff_password_resets(user_id,created_at desc);
create index if not exists staff_password_resets_expiry_idx on staff_password_resets(expires_at);
