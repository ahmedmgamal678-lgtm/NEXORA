create table notifications (
  id bigserial primary key,
  user_id int not null references users(id),
  kind text not null check (kind in ('task_due','invoice_due','task_overdue','invoice_overdue')),
  title text not null,
  message text not null,
  href text not null,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id, dedupe_key)
);
create index notifications_user_created_idx on notifications(user_id, created_at desc);
create index notifications_user_unread_idx on notifications(user_id, read_at) where read_at is null;
