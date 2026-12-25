create table if not exists client_portal_password_resets (
  token_hash text primary key,
  portal_user_id int not null references client_portal_users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists client_portal_password_resets_user_idx
  on client_portal_password_resets(portal_user_id, created_at desc);
create index if not exists client_portal_password_resets_expiry_idx
  on client_portal_password_resets(expires_at);
