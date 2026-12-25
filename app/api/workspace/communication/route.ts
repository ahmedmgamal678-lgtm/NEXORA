import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (!['admin','manager'].includes(user.role)) return NextResponse.json({ error: 'Manager access required' }, { status: 403 });
  const [requests,messages,projects] = await Promise.all([
    pool.query(`select r.id,r.title,r.description,r.priority,r.status,r.staff_note,r.client_response,r.created_at,c.name client_name,p.name project_name
      from change_requests r join clients c on c.id=r.client_id join projects p on p.id=r.project_id order by r.created_at desc limit 200`),
    pool.query(`select m.id,m.project_id,m.body,m.sender_kind,m.created_at,c.name client_name,p.name project_name
      from portal_messages m join clients c on c.id=m.client_id join projects p on p.id=m.project_id order by m.created_at desc limit 100`),
    pool.query(`select p.id,p.name,c.name client_name from projects p join clients c on c.id=p.client_id where p.archived_at is null order by p.id desc limit 200`)
  ]);
  return NextResponse.json({ requests: requests.rows, messages: messages.rows, projects: projects.rows });
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (!['admin','manager'].includes(user.role)) return NextResponse.json({ error: 'Manager access required' }, { status: 403 });

  const gate = await rateLimit(`staff-communication:${user.id}`, 30, 60);
  if (!gate.allowed) return NextResponse.json(
    { error: 'Too many messages. Please wait and try again.' },
    { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } },
  );

  const body = await req.json().catch(() => null);
  const projectId = Number(body?.project_id), message = String(body?.body ?? '').trim();
  if (!Number.isSafeInteger(projectId) || projectId < 1 || !message || message.length > 5000) return NextResponse.json({ error: 'Invalid project or message' }, { status: 400 });
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('app.user_id',$1,true)",[String(user.id)]);
    const project = (await c.query('select id,client_id from projects where id=$1 and archived_at is null',[projectId])).rows[0];
    if (!project) { await c.query('rollback'); return NextResponse.json({error:'Project not found'},{status:404}); }
    await c.query("insert into portal_messages(client_id,project_id,staff_user_id,sender_kind,body) values($1,$2,$3,'staff',$4)",[project.client_id,project.id,user.id,message]);
    await c.query('commit');
    return NextResponse.json({ok:true},{status:201});
  } catch {
    await c.query('rollback');
    return NextResponse.json({error:'Unable to send message'},{status:500});
  } finally {
    c.release();
  }
}
