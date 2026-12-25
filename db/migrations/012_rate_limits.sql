create table if not exists api_rate_limits (
  rate_key text primary key,
  window_started_at timestamptz not null,
  request_count integer not null default 0,
  expires_at timestamptz not null
);
create index if not exists api_rate_limits_expires_idx on api_rate_limits(expires_at);
