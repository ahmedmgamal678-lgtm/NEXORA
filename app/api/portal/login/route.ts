import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { q, pool } from '@/lib/db';
import { createPortalSession } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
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
  const action = String(form.get('action') ?? 'request');
  const email = String(form.get('email') ?? '').trim().toLowerCase().slice(0, 254);
  const ip = (req.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 64);

  if (action === 'request') {
    if (!/^\S+@\S+\.\S+$/.test(email)) return go(req, '/portal/login?error=invalid');
    const [byEmail, byIp] = await Promise.all([
      rateLimit('portal-otp:email:' + email, 3, 15 * 60),
      rateLimit('portal-otp:ip:' + ip, 10, 15 * 60),
    ]);
    if (!byEmail.allowed || !byIp.allowed) return go(req, '/portal/login?error=limited');
    const user = (await q('select id,email from client_portal_users where email=$1 and active=true', [email]))[0];
    // Keep the same response for known and unknown email addresses.
    if (user) {
      const webhookUrl = process.env.NEXORA_EMAIL_WEBHOOK_URL;
      const webhookSecret = process.env.NEXORA_EMAIL_WEBHOOK_SECRET;
      if (!webhookUrl || !webhookSecret) {
        console.error('Client OTP email delivery is not configured: webhook settings are missing.');
        return go(req, '/portal/login?error=delivery');
      }
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      const codeHash = digest(String(user.id) + ':' + code);
      await q("update client_portal_login_codes set used_at=now() where portal_user_id=$1 and used_at is null", [user.id]);
      await q("insert into client_portal_login_codes(portal_user_id,email,code_hash,expires_at) values($1,$2,$3,now()+interval '10 minutes')", [user.id, email, codeHash]);
      try {
        const response = await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: webhookSecret,
            to: email,
            subject: 'Your NEXORA Client Portal sign-in code',
            message: 'Your NEXORA sign-in code is ' + code + '. It expires in 10 minutes and can only be used once. If you did not request it, ignore this email.',
          }),
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
        });
        const result = await response.json().catch(() => ({})) as { success?: boolean; error?: string };
        if (!response.ok || result.success !== true) throw new Error(result.error || 'Email webhook did not confirm delivery');
      } catch (error) {
        await q("update client_portal_login_codes set used_at=now() where portal_user_id=$1 and used_at is null", [user.id]);
        console.error('Client portal OTP email failed', error);
        return go(req, '/portal/login?error=delivery');
      }
    }
    return go(req, '/portal/login?otp=1&email=' + encodeURIComponent(email) + '&sent=1');
  }

  if (action === 'verify') {
    const code = String(form.get('code') ?? '').trim();
    if (!/^\d{6}$/.test(code) || !/^\S+@\S+\.\S+$/.test(email)) return go(req, '/portal/login?otp=1&error=wrong&email=' + encodeURIComponent(email));
    const gate = await rateLimit('portal-otp-verify:' + email + ':' + ip, 10, 15 * 60);
    if (!gate.allowed) return go(req, '/portal/login?otp=1&error=limited&email=' + encodeURIComponent(email));
    const client = await pool.connect();
    let userId: number | undefined;
    try {
      await client.query('begin');
      const row = (await client.query(`select c.id,c.portal_user_id,c.code_hash,u.active
        from client_portal_login_codes c join client_portal_users u on u.id=c.portal_user_id
        where c.email=$1 and c.used_at is null and c.expires_at>now() and c.attempts<5 and u.active=true
        order by c.id desc limit 1 for update of c`, [email])).rows[0];
      if (row) {
        const expected = Buffer.from(row.code_hash, 'hex');
        const actual = Buffer.from(digest(String(row.portal_user_id) + ':' + code), 'hex');
        if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
          userId = Number(row.portal_user_id);
          await client.query('update client_portal_login_codes set used_at=now() where id=$1', [row.id]);
          await client.query('update client_portal_login_codes set used_at=now() where portal_user_id=$1 and used_at is null', [userId]);
        } else {
          await client.query('update client_portal_login_codes set attempts=attempts+1,used_at=case when attempts>=4 then now() else used_at end where id=$1', [row.id]);
        }
      }
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally { client.release(); }
    if (!userId) return go(req, '/portal/login?otp=1&error=wrong&email=' + encodeURIComponent(email));
    const response = go(req, '/portal');
    response.cookies.set('nexora_portal_session', await createPortalSession(userId), {
      httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
      path: '/', maxAge: 604800,
    });
    return response;
  }
  return go(req, '/portal/login?error=invalid');
}
