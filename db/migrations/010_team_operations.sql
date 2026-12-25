-- Team operations: skills, capacity, estimates and work logs.
alter table users add column if not exists weekly_capacity_hours numeric(5,2) not null default 40 check (weekly_capacity_hours between 1 and 168);
alter table tasks add column if not exists estimated_hours numeric(7,2) check (estimated_hours is null or estimated_hours between 0.25 and 10000);
create table team_skills (id serial primary key, user_id int not null references users on delete cascade, skill text not null check (length(trim(skill)) between 2 and 100), proficiency text not null default 'intermediate' check (proficiency in ('beginner','intermediate','advanced','expert')), created_at timestamptz not null default now(), unique(user_id,skill));
create table task_work_logs (id bigserial primary key, task_id int not null references tasks on delete cascade, user_id int not null references users, work_date date not null default current_date, hours numeric(7,2) not null check (hours > 0 and hours <= 24), notes text, created_at timestamptz not null default now());
create index team_skills_user_idx on team_skills(user_id);
create index task_work_logs_user_date_idx on task_work_logs(user_id,work_date);
create index task_work_logs_task_idx on task_work_logs(task_id);
create trigger audit_team_skills after insert or update or delete on team_skills for each row execute function audit();
create trigger keep_team_skills before delete on team_skills for each row execute function refuse();
create trigger audit_task_work_logs after insert or update or delete on task_work_logs for each row execute function audit();
create trigger keep_task_work_logs before delete on task_work_logs for each row execute function refuse();
