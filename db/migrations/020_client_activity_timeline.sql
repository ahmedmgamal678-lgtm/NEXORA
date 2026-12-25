-- Unified, immutable client timeline fed by database events.
create table client_activity (
  id bigserial primary key,
  client_id int not null references clients(id),
  actor_kind text not null default 'system' check (actor_kind in ('staff','client','system')),
  actor_id int,
  event_type text not null,
  entity_table text not null,
  entity_id bigint,
  summary text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index client_activity_timeline_idx on client_activity(client_id, created_at desc, id desc);
create index client_activity_entity_idx on client_activity(entity_table, entity_id);

create function capture_client_activity() returns trigger language plpgsql as $$
declare
  v_data jsonb;
  v_before jsonb;
  v_after jsonb;
  v_client_id int;
  v_project_id int;
  v_entity_id bigint;
  v_actor_id int;
  v_actor_kind text := 'system';
  v_action text := lower(tg_op);
  v_summary text;
begin
  if tg_op = 'DELETE' then
    v_data := to_jsonb(old);
    v_before := v_data;
    v_after := null;
  elsif tg_op = 'UPDATE' then
    v_data := to_jsonb(new);
    v_before := to_jsonb(old);
    v_after := v_data;
  else
    v_data := to_jsonb(new);
    v_before := null;
    v_after := v_data;
  end if;

  v_entity_id := nullif(v_data->>'id','')::bigint;
  if tg_table_name = 'clients' then
    v_client_id := v_entity_id::int;
  elsif v_data ? 'client_id' then
    v_client_id := nullif(v_data->>'client_id','')::int;
  end if;

  if v_client_id is null and v_data ? 'project_id' then
    v_project_id := nullif(v_data->>'project_id','')::int;
    if v_project_id is not null then
      select client_id into v_client_id from projects where id = v_project_id;
    end if;
  end if;

  if v_client_id is null and tg_table_name = 'payments' then
    select client_id into v_client_id from invoices where id = nullif(v_data->>'invoice_id','')::int;
  elsif v_client_id is null and tg_table_name = 'task_work_logs' then
    select p.client_id into v_client_id
      from tasks t join projects p on p.id=t.project_id
      where t.id=nullif(v_data->>'task_id','')::int;
  elsif v_client_id is null and tg_table_name = 'document_versions' then
    select coalesce(d.client_id,p.client_id) into v_client_id
      from documents d left join projects p on p.id=d.project_id
      where d.id=nullif(v_data->>'document_id','')::int;
  elsif v_client_id is null and tg_table_name = 'client_portal_sessions' then
    select client_id into v_client_id from client_portal_users
      where id=nullif(v_data->>'portal_user_id','')::int;
  end if;

  if v_client_id is null then return null; end if;

  v_actor_id := nullif(current_setting('app.user_id',true),'')::int;
  if v_actor_id is not null then
    v_actor_kind := 'staff';
  elsif nullif(v_data->>'portal_user_id','') is not null then
    v_actor_id := nullif(v_data->>'portal_user_id','')::int;
    v_actor_kind := 'client';
  elsif tg_table_name = 'client_portal_users' then
    v_actor_id := v_entity_id::int;
    v_actor_kind := 'client';
  end if;

  v_summary := case tg_table_name
    when 'clients' then 'Client profile ' || case v_action when 'INSERT' then 'created' when 'UPDATE' then 'updated' else 'archived' end
    when 'leads' then 'Lead ' || v_action
    when 'client_notes' then 'Client note ' || case v_action when 'INSERT' then 'added' else v_action end
    when 'proposals' then 'Proposal ' || v_action
    when 'contracts' then 'Contract ' || v_action
    when 'projects' then 'Project ' || v_action
    when 'tasks' then 'Task ' || v_action
    when 'project_stages' then 'Project stage ' || v_action
    when 'project_stage_history' then 'Project stage changed'
    when 'invoices' then 'Invoice ' || v_action
    when 'payments' then 'Payment ' || v_action
    when 'expenses' then 'Expense ' || v_action
    when 'documents' then 'Document ' || case v_action when 'INSERT' then 'uploaded' when 'UPDATE' then 'updated' else 'archived' end
    when 'document_versions' then 'Document version uploaded'
    when 'quality_reviews' then 'Quality review ' || v_action
    when 'project_members' then 'Project team ' || v_action
    when 'portal_messages' then case when v_data->>'sender_kind'='client' then 'Message received from client' else 'Message sent to client' end
    when 'change_requests' then 'Client change request ' || v_action
    when 'client_portal_users' then 'Client portal account ' || v_action
    else replace(tg_table_name,'_',' ') || ' ' || v_action
  end;

  insert into client_activity(client_id,actor_kind,actor_id,event_type,entity_table,entity_id,summary,before_data,after_data)
  values(v_client_id,v_actor_kind,v_actor_id,v_action,tg_table_name,v_entity_id,v_summary,
    case when v_before is null then null else v_before - 'password_hash' - 'storage_key' end,
    case when v_after is null then null else v_after - 'password_hash' - 'storage_key' end);
  return null;
end $$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'clients','leads','client_notes','proposals','contracts','projects','tasks',
    'project_stages','project_stage_history','invoices','payments','expenses',
    'documents','document_versions','quality_reviews','project_members',
    'portal_messages','change_requests','client_portal_users','client_portal_sessions',
    'task_work_logs'
  ] loop
    if to_regclass(t) is not null then
      execute format('create trigger client_timeline after insert or update or delete on %I for each row execute function capture_client_activity()',t);
    end if;
  end loop;
end $$;

create function freeze_client_activity() returns trigger language plpgsql as $$
begin
  raise exception 'Client activity history is immutable';
end $$;
create trigger freeze_client_activity before update or delete on client_activity
for each row execute function freeze_client_activity();
