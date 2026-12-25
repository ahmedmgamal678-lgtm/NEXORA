create table if not exists client_portal_invitations (
  token_hash text primary key,
  portal_user_id int not null references client_portal_users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by int references users(id),
  created_at timestamptz not null default now()
);
create index if not exists client_portal_invitations_user_idx
  on client_portal_invitations(portal_user_id, created_at desc);
create index if not exists client_portal_invitations_expiry_idx
  on client_portal_invitations(expires_at);
