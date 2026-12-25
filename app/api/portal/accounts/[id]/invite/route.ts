import { NextRequest, NextResponse } from 'next/server';
import { createHash, randomBytes } from 'node:crypto';
import { currentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });
  const staff = await currentUser();
  if (!staff || staff.role !== 'admin') return NextResponse.json({ error: 'Admin access required' }, { status: 403 });

  const { id: rawId } = await params;
  const accountId = Number(rawId);
  if (!Number.isSafeInteger(accountId) || accountId < 1) return NextResponse.json({ error: 'Invalid account' }, { status: 400 });
  const gate = await rateLimit(`portal-invite:${staff.id}`, 20, 60 * 60);
  if (!gate.allowed) return NextResponse.json({ error: 'Invitation limit reached. Try again later.' }, { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } });

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.NOTIFICATION_FROM_EMAIL;
  if (!apiKey || !from) return NextResponse.json({ error: 'Email delivery is not configured. Set RESEND_API_KEY and NOTIFICATION_FROM_EMAIL first.' }, { status: 503 });

  const client = await pool.connect();
  let tokenHash = '';
  try {
    await client.query('begin');
    const account = (await client.query(
      'select id,name,email from client_portal_users where id=$1 and active=true for update',
      [accountId],
    )).rows[0];
    if (!account) { await client.query('rollback'); return NextResponse.json({ error: 'Active portal account not found' }, { status: 404 }); }

    const token = randomBytes(32).toString('hex');
    tokenHash = digest(token);
    await client.query('update client_portal_invitations set used_at=now() where portal_user_id=$1 and used_at is null', [account.id]);
    await client.query(
      "insert into client_portal_invitations(token_hash,portal_user_id,expires_at,created_by) values($1,$2,now()+interval '7 days',$3)",
      [tokenHash, account.id, staff.id],
    );
    await client.query('commit');

    const link = new URL('/portal/accept-invite', req.nextUrl.origin);
    link.searchParams.set('token', token);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [account.email],
        subject: 'Your NEXORA Client Portal invitation',
        text: `Hello ${account.name},\n\nYou have been invited to the NEXORA Client Portal. Use the secure link below to set your password and activate your access. The link expires in 7 days and can only be used once.\n\n${link.toString()}\n\nIf you were not expecting this invitation, you can ignore this email.`,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      await client.query('delete from client_portal_invitations where token_hash=$1 and used_at is null', [tokenHash]);
      return NextResponse.json({ error: 'The invitation email could not be sent. Check the Resend sender configuration and try again.' }, { status: 502 });
    }
    return NextResponse.json({ ok: true, message: 'Invitation sent.' });
  } catch (error) {
    await client.query('rollback').catch(() => undefined);
    if (tokenHash) await client.query('delete from client_portal_invitations where token_hash=$1 and used_at is null', [tokenHash]).catch(() => undefined);
    console.error('Portal invitation failed', error);
    return NextResponse.json({ error: 'Unable to send the portal invitation.' }, { status: 500 });
  } finally {
    client.release();
  }
}
