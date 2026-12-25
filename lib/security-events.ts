import { q } from '@/lib/db';

export type SecurityEvent = 'login' | 'logout' | 'account_setup' | 'password_changed';

export async function logSecurityEvent(req: Request, userId: number, event: SecurityEvent) {
  const forwarded = req.headers.get('x-forwarded-for');
  const ip = (forwarded?.split(',')[0] || req.headers.get('x-real-ip') || '').trim().slice(0, 64) || null;
  const userAgent = req.headers.get('user-agent')?.slice(0, 500) || null;
  try {
    await q(
      'insert into security_events(staff_user_id,event,ip_address,user_agent) values($1,$2,$3,$4)',
      [userId, event, ip, userAgent],
    );
  } catch (error) {
    console.error('Unable to record security event', error);
  }
}
