import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { q } from './db';
export type User = { id: number; name: string; role: 'admin' | 'manager' | 'member' };
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const sessionTokenHash = sha;
export const hash = (p: string, salt = randomBytes(16).toString('hex')) => salt + ':' + scryptSync(p, salt, 64).toString('hex');
export const verify = (p: string, stored: string) => {
  // Treat malformed or legacy-corrupt hashes as a failed login, never as a server error.
  if (typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 2 || !/^[a-f0-9]{32}$/i.test(parts[0]) || !/^[a-f0-9]{128}$/i.test(parts[1])) return false;
  try {
    const candidate = Buffer.from(scryptSync(p, parts[0], 64).toString('hex'));
    const expected = Buffer.from(parts[1]);
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
};
export async function createSession(userId: number, metadata: { ipAddress?: string | null; userAgent?: string | null } = {}) {
  const token = randomBytes(32).toString('hex');
  const ua = (metadata.userAgent ?? '').slice(0, 1000) || null;
  const ip = (metadata.ipAddress ?? '').slice(0, 64) || null;
  const device = ua ? (/Edg\//.test(ua) ? 'Microsoft Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Unknown browser') : 'Unknown device';
  await q("insert into sessions(token_hash,user_id,expires_at,ip_address,user_agent,device_label) values($1,$2,now()+interval '7 days',$3,$4,$5)", [sha(token), userId, ip, ua, device]);
  return token;
}
export const endSession = (t: string) => q('delete from sessions where token_hash=$1', [sha(t)]);
export async function currentUser(): Promise<User | undefined> {
  const t = (await cookies()).get('session')?.value;
  if (!t) return;
  const tokenHash = sha(t);
  await q("update sessions set last_seen_at=now() where token_hash=$1 and expires_at>now() and last_seen_at < now()-interval '5 minutes'", [tokenHash]);
  return (await q('select u.id,u.name,u.role from sessions s join users u on u.id=s.user_id where s.token_hash=$1 and s.expires_at>now() and u.active', [tokenHash]))[0];
}

export type PortalUser = { id: number; client_id: number; name: string; email: string };
export async function createPortalSession(portalUserId: number) {
  const token = randomBytes(32).toString('hex');
  await q('insert into client_portal_sessions(token_hash,portal_user_id,expires_at) values($1,$2,now()+interval \'7 days\')', [sha(token), portalUserId]);
  return token;
}
export async function currentPortalUser(): Promise<PortalUser | undefined> {
  const t = (await cookies()).get('nexora_portal_session')?.value;
  if (!t) return;
  return (await q(`select u.id,u.client_id,u.name,u.email from client_portal_sessions s
    join client_portal_users u on u.id=s.portal_user_id
    where s.token_hash=$1 and s.expires_at>now() and u.active`, [sha(t)]))[0];
}
export const endPortalSession = (t: string) => q('delete from client_portal_sessions where token_hash=$1', [sha(t)]);
