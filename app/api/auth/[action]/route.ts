import { NextRequest, NextResponse } from 'next/server';
import { pool, q } from '@/lib/db';
import { hash, verify, createSession, endSession, currentUser } from '@/lib/auth';
import { logSecurityEvent } from '@/lib/security-events';
import { rateLimit } from '@/lib/rate-limit';
const go = (path: string) => new NextResponse(null, { status: 303, headers: { Location: path } });
export async function POST(req: NextRequest, { params }: { params: Promise<{ action: string }> }) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });
  const { action } = await params;
  if (action === 'login' || action === 'setup') {
    const identity = action === 'login' ? String((await req.clone().formData()).get('email') ?? '').toLowerCase().slice(0,254) : 'initial-setup';
    const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0,64);
    const perIdentity = await rateLimit(`auth:${action}:identity:${identity}`, action === 'login' ? 8 : 3, 15 * 60);
    const perIp = await rateLimit(`auth:${action}:ip:${ip}`, action === 'login' ? 20 : 5, 15 * 60);
    const gate = !perIdentity.allowed ? perIdentity : perIp;
    if (!perIdentity.allowed || !perIp.allowed) return new NextResponse('Too many attempts. Try again later.', { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } });
  }
  if (action === 'logout') {
    const staff = await currentUser();
    if (staff) await logSecurityEvent(req, staff.id, 'logout');
    await endSession(req.cookies.get('session')?.value ?? '');
    const res = go('/login'); res.cookies.delete('session'); return res;
  }
  const f = await req.formData();
  const [name, email, password] = ['name', 'email', 'password'].map(k => String(f.get(k) ?? '').trim());
  let id: number;
  if (action === 'setup') {
    if (!name || !email.includes('@') || password.length < 10) return go('/login?error=invalid');
    const c = await pool.connect();
    try {
      await c.query('begin'); await c.query('lock table users in exclusive mode');
      if ((await c.query('select 1 from users limit 1')).rowCount) { await c.query('rollback'); return go('/login'); }
      id = (await c.query("insert into users(name,email,password_hash,role) values($1,$2,$3,'admin') returning id", [name, email.toLowerCase(), hash(password)])).rows[0].id;
      await c.query('commit');
    } finally { c.release(); }
  } else if (action === 'login') {
    const [u] = await q('select id,password_hash from users where email=$1 and active', [email.toLowerCase()]);
    if (!u || !verify(password, u.password_hash)) return go('/login?error=wrong');
    id = u.id;
  } else return new NextResponse('Not found', { status: 404 });
  const res = go('/');
  const sessionToken = await createSession(id, { ipAddress: (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '').split(',')[0].trim(), userAgent: req.headers.get('user-agent') });
  await logSecurityEvent(req, id, action === 'setup' ? 'account_setup' : 'login');
  res.cookies.set('session', sessionToken, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 604800 });
  return res;
}
