import { NextRequest, NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { createPortalSession, verify } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const go = (req: NextRequest, path: string) => NextResponse.redirect(new URL(path, req.url), 303);
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.get('host'); } catch { return false; }
}

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return new NextResponse('Forbidden', { status: 403 });
  let form: FormData;
  try { form = await req.formData(); } catch { return go(req, '/portal/login?error=invalid'); }
  const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 254);
  const password = String(form.get('password') ?? '');
  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 64);
  if (!/^\S+@\S+\.\S+$/.test(email) || !password || password.length > 1024) {
    return go(req, '/portal/login?error=invalid');
  }

  const [byEmail, byIp] = await Promise.all([
    rateLimit('portal-password:email:' + email, 5, 15 * 60),
    rateLimit('portal-password:ip:' + ip, 20, 15 * 60),
  ]);
  if (!byEmail.allowed || !byIp.allowed) return go(req, '/portal/login?error=limited');

  const user = (await q('select id,password_hash from client_portal_users where email=$1 and active=true', [email]))[0];
  // Use the same public error for unknown accounts and incorrect passwords.
  if (!user || !verify(password, user.password_hash)) {
    return go(req, '/portal/login?error=credentials');
  }

  const response = go(req, '/portal');
  response.cookies.set('nexora_portal_session', await createPortalSession(Number(user.id)), {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    path: '/', maxAge: 604800,
  });
  return response;
}
