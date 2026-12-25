alter table users add column job_title text, add column is_contractor boolean not null default false, add column active boolean not null default true;
alter table clients add constraint clients_status check(status in ('lead','active','inactive'));
create table leads(id serial primary key, name text not null, email text, phone text, stage text not null default 'new' check(stage in ('new','assessment','proposal','approved','lost')),
 owner_id int references users, client_id int references clients, archived_at timestamptz, created_at timestamptz not null default now());
create table client_notes(id serial primary key, client_id int not null references clients, author_id int not null references users, body text not null, archived_at timestamptz, created_at timestamptz not null default now());
create table proposals(id serial primary key, client_id int not null references clients, lead_id int references leads, title text not null,
 total numeric(14,2) not null check(total>0), status text not null default 'draft' check(status in ('draft','sent','approved','rejected')), archived_at timestamptz, created_at timestamptz not null default now(), unique(id,client_id));
alter table projects add column proposal_id int unique, add column archived_at timestamptz, add unique(id,client_id),
 add foreign key(proposal_id,client_id) references proposals(id,client_id);
alter table tasks add column archived_at timestamptz;
create table project_members(project_id int references projects, user_id int references users, primary key(project_id,user_id));
create table invoices(id serial primary key, number text not null unique, client_id int not null references clients, project_id int,
 amount numeric(14,2) not null check(amount>0), status text not null default 'draft' check(status in ('draft','issued','void')), issued_on date not null default current_date, due_on date,
 foreign key(project_id,client_id) references projects(id,client_id));
create table payments(id serial primary key, invoice_id int not null references invoices, amount numeric(14,2) not null check(amount>0), received_on date not null, voided_at timestamptz);
create table expenses(id serial primary key, project_id int references projects, payee_id int references users, category text not null, amount numeric(14,2) not null check(amount>0),
 status text not null default 'pending' check(status in ('pending','paid')), paid_on date, voided_at timestamptz, check(status<>'paid' or paid_on is not null));
create table documents(id serial primary key, client_id int references clients, project_id int references projects, name text not null, category text, storage_key text not null,
 uploaded_by int not null references users, archived_at timestamptz, created_at timestamptz not null default now(), check(client_id is not null or project_id is not null));
create table quality_reviews(id serial primary key, project_id int not null references projects, reviewer_id int not null references users, decision text not null check(decision in ('approved','rejected')), comment text, created_at timestamptz not null default now());
create table audit_logs(id bigserial primary key, user_id int, action text not null, table_name text not null, before jsonb, after jsonb, at timestamptz not null default now());

-- carry over old transactions; the original table is kept
do $$ declare t record; inv int; begin
 if exists(select 1 from transactions where type='income' and project_id is null) then raise exception 'Income without a project: assign one before migrating'; end if;
 for t in select x.*, p.client_id from transactions x left join projects p on p.id=x.project_id loop
  if t.type='income' then
   insert into invoices(number,client_id,project_id,amount,status,issued_on) values('LEGACY-'||t.id,t.client_id,t.project_id,t.amount,'issued',coalesce(t.paid_on,current_date)) returning id into inv;
   if t.status='paid' then insert into payments(invoice_id,amount,received_on) values(inv,t.amount,t.paid_on); end if;
  else insert into expenses(project_id,category,amount,status,paid_on) values(t.project_id,'legacy',t.amount,t.status,t.paid_on); end if;
 end loop; end $$;
alter table transactions rename to transactions_legacy;

create function refuse() returns trigger language plpgsql as $$ begin raise exception '% on % is not allowed', tg_op, tg_table_name using errcode='P0001'; end $$;
create function audit() returns trigger language plpgsql as $$ begin
 insert into audit_logs(user_id,action,table_name,before,after) values(nullif(current_setting('app.user_id',true),'')::int, tg_op, tg_table_name,
  to_jsonb(old)-'password_hash', to_jsonb(new)-'password_hash'); return null; end $$;
do $$ declare n text; begin
 foreach n in array array['users','clients','leads','client_notes','proposals','projects','tasks','invoices','payments','expenses','documents','quality_reviews','project_members'] loop
  execute format('create trigger audit after insert or update or delete on %I for each row execute function audit()', n);
  if n<>'project_members' then execute format('create trigger keep before delete on %I for each row execute function refuse()', n); end if;
 end loop; end $$;
create trigger frozen before update or delete on audit_logs for each row execute function refuse();
create trigger frozen_review before update on quality_reviews for each row execute function refuse();

create function project_rules() returns trigger language plpgsql as $$ begin
 if new.proposal_id is not null and (tg_op='INSERT' or new.proposal_id is distinct from old.proposal_id)
    and not exists(select 1 from proposals where id=new.proposal_id and status='approved' and archived_at is null) then raise exception 'The proposal is not approved'; end if;
 if new.status='delivered' and (tg_op='INSERT' or old.status<>'delivered')
    and coalesce((select decision from quality_reviews where project_id=new.id order by id desc limit 1),'')<>'approved' then raise exception 'Delivery needs an approved quality review'; end if;
 return new; end $$;
create trigger rules before insert or update on projects for each row execute function project_rules();
create function payment_rules() returns trigger language plpgsql as $$ declare i invoices; begin
 if tg_op='UPDATE' then
  if old.voided_at is not null or (to_jsonb(new)-'voided_at')<>(to_jsonb(old)-'voided_at') then raise exception 'Payments can only be voided'; end if; return new; end if;
 select * into i from invoices where id=new.invoice_id for update;
 if i.status<>'issued' then raise exception 'Invoice is not issued'; end if;
 if new.amount + coalesce((select sum(amount) from payments where invoice_id=i.id and voided_at is null),0) > i.amount then raise exception 'Payment exceeds the invoice balance'; end if;
 return new; end $$;
create trigger rules before insert or update on payments for each row execute function payment_rules();
create function invoice_rules() returns trigger language plpgsql as $$ begin
 if old.status='void' then raise exception 'A void invoice cannot change'; end if;
 if old.status='issued' and (new.status='draft' or (new.amount,new.client_id,new.number) is distinct from (old.amount,old.client_id,old.number)) then raise exception 'Issued invoices are locked: void and reissue'; end if;
 if new.status='void' and exists(select 1 from payments where invoice_id=old.id and voided_at is null) then raise exception 'Void its payments first'; end if;
 return new; end $$;
create trigger rules before update on invoices for each row execute function invoice_rules();

create view invoice_balances as select i.*, coalesce(p.paid,0) paid, case when i.status='issued' then i.amount-coalesce(p.paid,0) else 0 end outstanding
 from invoices i left join (select invoice_id, sum(amount) paid from payments where voided_at is null group by 1) p on p.invoice_id=i.id;
create view project_finance as select p.id project_id, pr.total quoted,
 coalesce((select sum(amount) from invoices where project_id=p.id and status='issued'),0) invoiced,
 coalesce((select sum(paid) from invoice_balances where project_id=p.id),0) received,
 coalesce((select sum(amount) from expenses where project_id=p.id and status='paid' and voided_at is null),0) expenses,
 coalesce((select sum(paid) from invoice_balances where project_id=p.id),0) - coalesce((select sum(amount) from expenses where project_id=p.id and status='paid' and voided_at is null),0) profit
 from projects p left join proposals pr on pr.id=p.proposal_id;

do $$ declare x text; begin foreach x in array array['sessions:user_id','leads:owner_id','leads:client_id','client_notes:client_id','proposals:client_id','projects:client_id','projects:manager_id','projects:status',
 'tasks:project_id','tasks:assignee_id','project_members:user_id','invoices:client_id','invoices:project_id','payments:invoice_id','payments:received_on','expenses:project_id','expenses:paid_on',
 'documents:client_id','documents:project_id','quality_reviews:project_id','audit_logs:at'] loop
 execute format('create index on %I(%I)', split_part(x,':',1), split_part(x,':',2)); end loop; end $$;
