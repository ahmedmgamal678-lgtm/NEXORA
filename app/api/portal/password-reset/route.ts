import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomBytes } from 'node:crypto';
import { pool, q } from '@/lib/db';
import { hash } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const redirect = (req: NextRequest, path: string) => NextResponse.redirect(new URL(path, req.url), 303);

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return redirect(req, '/portal/password-reset?error=invalid');
  }

  const action = String(form.get('action') ?? 'request');
  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 64);

  if (action === 'request') {
    const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 254);
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return redirect(req, '/portal/password-reset?error=invalid');

    const [byEmail, byIp] = await Promise.all([
      rateLimit(`portal-reset:email:${email}`, 3, 60 * 60),
      rateLimit(`portal-reset:ip:${ip}`, 8, 60 * 60),
    ]);
    if (!byEmail.allowed || !byIp.allowed) return redirect(req, '/portal/password-reset?error=limited');

    const [user] = await q('select id,email from client_portal_users where email=$1 and active=true', [email]);
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.NOTIFICATION_FROM_EMAIL;
    if (user && apiKey && from) {
      const token = randomBytes(32).toString('hex');
      const tokenHash = digest(token);
      await q('insert into client_portal_password_resets(token_hash,portal_user_id,expires_at) values($1,$2,now()+interval \'30 minutes\')', [tokenHash, user.id]);
      const link = new URL('/portal/password-reset', req.nextUrl.origin);
      link.searchParams.set('token', token);
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from,
            to: [user.email],
            subject: 'Reset your NEXORA Client Portal password',
            text: `A password reset was requested for your NEXORA Client Portal account. This link expires in 30 minutes and can only be used once:\n\n${link.toString()}\n\nIf you did not request this, you can ignore this email.`,
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`Email provider returned ${response.status}`);
      } catch (error) {
        await q('delete from client_portal_password_resets where token_hash=$1 and used_at is null', [tokenHash]);
        console.error('Portal password reset email could not be sent', error);
      }
    }
    // Always show the same result so the endpoint does not disclose whether an email is registered.
    return redirect(req, '/portal/password-reset?sent=1');
  }

  if (action === 'reset') {
    const token = String(form.get('token') ?? '');
    const password = String(form.get('password') ?? '');
    if (!/^[a-f0-9]{64}$/.test(token) || password.length < 12 || password.length > 1024) {
      return redirect(req, '/portal/password-reset?error=invalid');
    }
    const tokenHash = digest(token);
    const gate = await rateLimit(`portal-reset:complete:${tokenHash}`, 5, 60 * 60);
    if (!gate.allowed) return redirect(req, '/portal/password-reset?error=limited');

    const client = await pool.connect();
    try {
      await client.query('begin');
      const reset = (await client.query(
        'select portal_user_id from client_portal_password_resets where token_hash=$1 and used_at is null and expires_at>now() for update',
        [tokenHash],
      )).rows[0];
      if (!reset) {
        await client.query('rollback');
        return redirect(req, '/portal/password-reset?error=invalid');
      }
      const changed = await client.query('update client_portal_users set password_hash=$1 where id=$2 and active=true', [hash(password), reset.portal_user_id]);
      if (changed.rowCount !== 1) {
        await client.query('rollback');
        return redirect(req, '/portal/password-reset?error=invalid');
      }
      await client.query('delete from client_portal_sessions where portal_user_id=$1', [reset.portal_user_id]);
      await client.query('update client_portal_password_resets set used_at=now() where portal_user_id=$1 and used_at is null', [reset.portal_user_id]);
      await client.query('commit');
      return redirect(req, '/portal/login?reset=1');
    } catch (error) {
      await client.query('rollback');
      console.error('Portal password reset failed', error);
      return redirect(req, '/portal/password-reset?error=invalid');
    } finally {
      client.release();
    }
  }

  return redirect(req, '/portal/password-reset?error=invalid');
}
