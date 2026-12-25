-- Client-facing project communication and change requests.
create table portal_messages (
  id bigserial primary key,
  client_id int not null references clients(id),
  project_id int not null,
  portal_user_id int references client_portal_users(id),
  staff_user_id int references users(id),
  sender_kind text not null check (sender_kind in ('client','staff')),
  body text not null check (length(trim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  foreign key(project_id, client_id) references projects(id, client_id),
  check ((sender_kind='client' and portal_user_id is not null and staff_user_id is null)
      or (sender_kind='staff' and staff_user_id is not null and portal_user_id is null))
);
create table change_requests (
  id bigserial primary key,
  client_id int not null references clients(id),
  project_id int not null,
  portal_user_id int not null references client_portal_users(id),
  title text not null check (length(trim(title)) between 1 and 160),
  description text not null check (length(trim(description)) between 1 and 5000),
  status text not null default 'submitted' check (status in ('submitted','reviewing','approved','declined','in_progress','completed')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  staff_note text,
  reviewed_by int references users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key(project_id, client_id) references projects(id, client_id)
);
create index portal_messages_project_created_idx on portal_messages(project_id, created_at desc);
create index change_requests_client_created_idx on change_requests(client_id, created_at desc);
create trigger audit_portal_messages after insert on portal_messages for each row execute function audit();
create trigger keep_portal_messages before update or delete on portal_messages for each row execute function refuse();
create trigger audit_change_requests after insert or update on change_requests for each row execute function audit();
create trigger keep_change_requests before delete on change_requests for each row execute function refuse();
alter table documents add column shared_with_client boolean not null default false;
create index documents_shared_client_idx on documents(client_id, shared_with_client) where archived_at is null;
