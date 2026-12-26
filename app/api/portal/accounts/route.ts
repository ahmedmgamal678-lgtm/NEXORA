import { NextRequest, NextResponse } from 'next/server';
import { currentUser, hash } from '@/lib/auth';
import { pool, q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
export async function GET() {
  const user = await currentUser();
  if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  return NextResponse.json(await q(`select p.id,p.client_id,p.name,p.email,p.active,p.created_at,c.name client_name
    from client_portal_users p join clients c on c.id=p.client_id order by p.id desc`));
}
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });
  const user = await currentUser();
  if (!user || user.role !== 'admin') return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const gate = await rateLimit(`portal-account-create:${user.id}`, 20, 60 * 60);
  if (!gate.allowed) return NextResponse.json({ error: 'Account creation limit reached. Try again later.' }, { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } });
  const b = await req.json().catch(() => null);
  if (!b || !Number.isInteger(b.client_id) || b.client_id < 1 || typeof b.name !== 'string' || !b.name.trim() || typeof b.email !== 'string' || !/^\S+@\S+\.\S+$/.test(b.email) || typeof b.password !== 'string' || b.password.length < 12 || b.password.length > 1024) {
    return NextResponse.json({ error: 'Provide a client, name, valid email and a password of at least 12 characters.' }, { status: 400 });
  }
  try {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query("select set_config('app.user_id',$1,true)", [String(user.id)]);
      const exists = await c.query('select 1 from clients where id=$1 and archived_at is null', [b.client_id]);
      if (!exists.rowCount) { await c.query('rollback'); return NextResponse.json({ error: 'Client not found' }, { status: 404 }); }
      const row = (await c.query(`insert into client_portal_users(client_id,name,email,password_hash) values($1,$2,$3,$4)
        returning id,client_id,name,email,active,created_at`, [b.client_id,b.name.trim(),b.email.trim().toLowerCase(),hash(b.password)])).rows[0];
      await c.query('commit');
      return NextResponse.json(row, { status: 201 });
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  } catch (e) {
    if ((e as { code?: string }).code === '23505') return NextResponse.json({ error: 'This email already has a portal account.' }, { status: 409 });
    console.error(e); return NextResponse.json({ error: 'Unable to create portal account.' }, { status: 500 });
  }
}
