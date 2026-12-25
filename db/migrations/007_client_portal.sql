create table client_portal_users (
  id serial primary key,
  client_id int not null references clients(id),
  name text not null,
  email text not null unique,
  password_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table client_portal_sessions (
  token_hash text primary key,
  portal_user_id int not null references client_portal_users(id) on delete cascade,
  expires_at timestamptz not null
);
create index client_portal_sessions_user_idx on client_portal_sessions(portal_user_id);
create index client_portal_users_client_idx on client_portal_users(client_id);
create trigger audit after insert or update or delete on client_portal_users for each row execute function audit();
create trigger keep before delete on client_portal_users for each row execute function refuse();
