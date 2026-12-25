-- Custom, per-project workflow stages. Existing projects remain valid without stages.
create table project_stages (
 id serial primary key,
 project_id int not null references projects(id),
 name text not null check(length(trim(name)) between 1 and 100),
 position int not null check(position >= 0),
 color text not null default '#7657d5' check(color ~ '^#[0-9A-Fa-f]{6}$'),
 is_terminal boolean not null default false,
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 unique(project_id, position),
 unique(id, project_id)
);
alter table projects add column current_stage_id int;
alter table projects add constraint projects_current_stage_fk foreign key(current_stage_id, id) references project_stages(id, project_id) deferrable initially immediate;
alter table tasks add column stage_id int;
alter table tasks add constraint tasks_stage_project_fk foreign key(stage_id, project_id) references project_stages(id, project_id);
create table project_stage_history (
 id bigserial primary key, project_id int not null references projects(id),
 from_stage_id int references project_stages(id), to_stage_id int not null references project_stages(id),
 changed_by int references users(id), note text, changed_at timestamptz not null default now()
);
create function workflow_stage_rules() returns trigger language plpgsql as $$ begin
 if new.current_stage_id is not null and not exists(select 1 from project_stages s where s.id=new.current_stage_id and s.project_id=new.id and s.archived_at is null) then
  raise exception 'Selected stage does not belong to this project'; end if;
 if tg_op='UPDATE' and new.current_stage_id is distinct from old.current_stage_id then
  insert into project_stage_history(project_id,from_stage_id,to_stage_id,changed_by) values(new.id,old.current_stage_id,new.current_stage_id,nullif(current_setting('app.user_id',true),'')::int);
 end if; return new; end $$;
create trigger workflow_stage_insert before insert on projects for each row execute function workflow_stage_rules();
create trigger workflow_stage_update before update of current_stage_id on projects for each row execute function workflow_stage_rules();
create function task_stage_rules() returns trigger language plpgsql as $$ begin
 if new.stage_id is not null and not exists(select 1 from project_stages s where s.id=new.stage_id and s.project_id=new.project_id and s.archived_at is null) then raise exception 'Task stage must belong to its project'; end if; return new; end $$;
create trigger task_stage_insert before insert on tasks for each row execute function task_stage_rules();
create trigger task_stage_update before update of stage_id,project_id on tasks for each row execute function task_stage_rules();
create trigger audit_project_stages after insert or update or delete on project_stages for each row execute function audit();
create trigger keep_project_stages before delete on project_stages for each row execute function refuse();
create trigger audit_project_stage_history after insert or update or delete on project_stage_history for each row execute function audit();
create trigger keep_project_stage_history before update or delete on project_stage_history for each row execute function refuse();
create index project_stages_project_position_idx on project_stages(project_id,position) where archived_at is null;
create index project_stage_history_project_date_idx on project_stage_history(project_id,changed_at desc);
