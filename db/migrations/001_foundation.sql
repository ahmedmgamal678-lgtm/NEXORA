create table users(id serial primary key, name text not null, email text not null unique, password_hash text not null,
 role text not null check(role in ('admin','manager','member')), created_at timestamptz not null default now());
create table sessions(token_hash text primary key, user_id int not null references users on delete cascade, expires_at timestamptz not null);
create table clients(id serial primary key, name text not null, business_type text, email text, phone text,
 status text not null default 'lead', archived_at timestamptz, created_at timestamptz not null default now());
create table projects(id serial primary key, client_id int not null references clients, manager_id int references users,
 name text not null, category text, status text not null default 'planning' check(status in ('planning','in_progress','review','pending','delivered','cancelled')),
 progress int not null default 0 check(progress between 0 and 100), budget numeric(14,2), deadline date, created_at timestamptz not null default now());
create table tasks(id serial primary key, project_id int not null references projects on delete cascade, parent_id int references tasks,
 assignee_id int references users, title text not null, due_date date, done boolean not null default false);
create table transactions(id serial primary key, project_id int references projects, type text not null check(type in ('income','expense')),
 amount numeric(14,2) not null check(amount>0), status text not null check(status in ('pending','paid')), paid_on date,
 check(status<>'paid' or paid_on is not null));
create table activity(id serial primary key, message text not null, created_at timestamptz not null default now());
