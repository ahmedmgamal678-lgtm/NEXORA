import { NextRequest, NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { verify, createPortalSession } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.redirect(new URL('/portal/login?error=invalid', req.url), 303);
  }

  const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 254);
  const password = String(form.get('password') ?? '');
  if (!email || email.length > 254 || password.length > 1024) {
    return NextResponse.redirect(new URL('/portal/login?error=wrong', req.url), 303);
  }

  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 64);
  const [byEmail, byIp] = await Promise.all([
    rateLimit(`portal-auth:email:${email}`, 8, 15 * 60),
    rateLimit(`portal-auth:ip:${ip}`, 25, 15 * 60),
  ]);
  if (!byEmail.allowed || !byIp.allowed) {
    const retryAfter = Math.max(byEmail.retryAfter, byIp.retryAfter);
    const response = NextResponse.redirect(new URL('/portal/login?error=limited', req.url), 303);
    response.headers.set('Retry-After', String(retryAfter));
    return response;
  }

  const [user] = await q('select id,password_hash from client_portal_users where email=$1 and active', [email]);
  if (!user || !verify(password, user.password_hash)) {
    return NextResponse.redirect(new URL('/portal/login?error=wrong', req.url), 303);
  }

  const res = NextResponse.redirect(new URL('/portal', req.url), 303);
  res.cookies.set('nexora_portal_session', await createPortalSession(user.id), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 604800,
  });
  return res;
}
