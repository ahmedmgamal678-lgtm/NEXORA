create table notification_email_outbox (
  id bigserial primary key,
  notification_id bigint not null unique references notifications(id) on delete cascade,
  user_id int not null references users(id),
  recipient text not null,
  subject text not null,
  body text not null,
  status text not null default 'pending' check(status in ('pending','sending','sent','failed')),
  attempts int not null default 0 check(attempts between 0 and 10),
  next_attempt_at timestamptz not null default now(),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index notification_email_outbox_pending_idx on notification_email_outbox(next_attempt_at,id) where status='pending';
