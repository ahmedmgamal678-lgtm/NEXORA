import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { pool } from '@/lib/db';
import { hash } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.redirect(new URL('/portal/accept-invite?error=invalid', req.url), 303);
  const token = String(form.get('token') ?? '');
  const password = String(form.get('password') ?? '');
  if (!/^[a-f0-9]{64}$/.test(token) || password.length < 12 || password.length > 1024) {
    return NextResponse.redirect(new URL('/portal/accept-invite?error=invalid', req.url), 303);
  }
  const tokenHash = digest(token);
  const gate = await rateLimit(`portal-invite-accept:${tokenHash}`, 5, 60 * 60);
  if (!gate.allowed) return NextResponse.redirect(new URL('/portal/accept-invite?error=limited', req.url), 303);

  const client = await pool.connect();
  try {
    await client.query('begin');
    const invitation = (await client.query(
      'select i.portal_user_id from client_portal_invitations i join client_portal_users u on u.id=i.portal_user_id where i.token_hash=$1 and i.used_at is null and i.expires_at>now() and u.active=true for update of i',
      [tokenHash],
    )).rows[0];
    if (!invitation) {
      await client.query('rollback');
      return NextResponse.redirect(new URL('/portal/accept-invite?error=invalid', req.url), 303);
    }
    const changed = await client.query(
      'update client_portal_users set password_hash=$1 where id=$2 and active=true',
      [hash(password), invitation.portal_user_id],
    );
    if (changed.rowCount !== 1) {
      await client.query('rollback');
      return NextResponse.redirect(new URL('/portal/accept-invite?error=invalid', req.url), 303);
    }
    await client.query('delete from client_portal_sessions where portal_user_id=$1', [invitation.portal_user_id]);
    await client.query('update client_portal_invitations set used_at=now() where portal_user_id=$1 and used_at is null', [invitation.portal_user_id]);
    await client.query('commit');
    return NextResponse.redirect(new URL('/portal/login?invited=1', req.url), 303);
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    console.error('Portal invitation acceptance failed', error);
    return NextResponse.redirect(new URL('/portal/accept-invite?error=invalid', req.url), 303);
  } finally {
    client.release();
  }
}
