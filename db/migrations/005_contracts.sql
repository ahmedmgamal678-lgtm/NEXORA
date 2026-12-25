create table contracts (
  id serial primary key,
  reference text not null unique,
  client_id int not null references clients,
  project_id int,
  title text not null,
  amount numeric(14,2) not null check(amount > 0),
  status text not null default 'draft' check(status in ('draft','sent','accepted','rejected','expired')),
  sent_on date,
  expires_on date,
  notes text,
  created_by int not null references users,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  check(expires_on is null or sent_on is null or expires_on >= sent_on),
  foreign key(project_id, client_id) references projects(id, client_id)
);
create index contracts_client_idx on contracts(client_id);
create index contracts_status_idx on contracts(status) where archived_at is null;
create trigger audit after insert or update or delete on contracts for each row execute function audit();
create trigger keep before delete on contracts for each row execute function refuse();
