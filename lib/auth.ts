import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { q } from './db';
export type User = { id: number; name: string; role: 'admin' | 'manager' | 'member' };
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export const hash = (p: string, salt = randomBytes(16).toString('hex')) => salt + ':' + scryptSync(p, salt, 64).toString('hex');
export const verify = (p: string, stored: string) => timingSafeEqual(Buffer.from(hash(p, stored.split(':')[0])), Buffer.from(stored));
export async function createSession(userId: number) {
  const token = randomBytes(32).toString('hex');
  await q("insert into sessions values($1,$2,now()+interval '7 days')", [sha(token), userId]);
  return token;
}
export const endSession = (t: string) => q('delete from sessions where token_hash=$1', [sha(t)]);
export async function currentUser(): Promise<User | undefined> {
  const t = (await cookies()).get('session')?.value;
  if (!t) return;
  return (await q('select u.id,u.name,u.role from sessions s join users u on u.id=s.user_id where token_hash=$1 and expires_at>now() and u.active', [sha(t)]))[0];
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
