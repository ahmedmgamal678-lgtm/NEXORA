import { q } from './db';

/** Persistent fixed-window limiter; works across server instances sharing PostgreSQL. */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const rows = await q(`
    insert into api_rate_limits(rate_key,window_started_at,request_count,expires_at)
    values($1,now(),1,now()+($2::text||' seconds')::interval)
    on conflict(rate_key) do update set
      window_started_at=case when api_rate_limits.window_started_at <= now()-($2::text||' seconds')::interval then now() else api_rate_limits.window_started_at end,
      request_count=case when api_rate_limits.window_started_at <= now()-($2::text||' seconds')::interval then 1 else api_rate_limits.request_count+1 end,
      expires_at=now()+($2::text||' seconds')::interval
    returning request_count, greatest(0, ceil(extract(epoch from (window_started_at+($2::text||' seconds')::interval-now())))::int) as retry_after
  `, [key, windowSeconds]);
  const count = Number(rows[0]?.request_count ?? 0);
  // Opportunistic bounded cleanup; expired rows are not needed for correctness.
  if (Math.random() < 0.01) await q('delete from api_rate_limits where expires_at < now()');
  return { allowed: count <= limit, retryAfter: Number(rows[0]?.retry_after ?? windowSeconds) };
}
