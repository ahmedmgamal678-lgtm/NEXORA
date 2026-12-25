import { NextRequest, NextResponse } from 'next/server';
import { q } from '@/lib/db';
import { verify, createPortalSession } from '@/lib/auth';
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });
  const form = await req.formData();
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  const [user] = await q('select id,password_hash from client_portal_users where email=$1 and active', [email]);
  if (!user || !verify(password, user.password_hash)) return NextResponse.redirect(new URL('/portal/login?error=wrong', req.url), 303);
  const res = NextResponse.redirect(new URL('/portal', req.url), 303);
  res.cookies.set('nexora_portal_session', await createPortalSession(user.id), { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 604800 });
  return res;
}
