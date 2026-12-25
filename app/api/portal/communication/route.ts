import { NextRequest, NextResponse } from 'next/server';
import { currentPortalUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return new NextResponse('Forbidden', { status: 403 });
  const user = await currentPortalUser();
  if (!user) return NextResponse.redirect(new URL('/portal/login', req.url), 303);

  const gate = await rateLimit(`portal-communication:${user.id}`, 20, 60);
  if (!gate.allowed) {
    return NextResponse.json(
      { error: 'You are sending requests too quickly. Please wait and try again.' },
      { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } },
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Invalid form submission' }, { status: 400 });
  }
  const action = String(form.get('action') ?? '');
  const projectId = Number(form.get('project_id'));
  if (!Number.isSafeInteger(projectId) || projectId < 1) return NextResponse.json({ error: 'Invalid project' }, { status: 400 });
  const project = (await q('select id from projects where id=$1 and client_id=$2 and archived_at is null', [projectId, user.client_id]))[0];
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  if (action === 'message') {
    const body = String(form.get('body') ?? '').trim();
    if (!body || body.length > 5000) return NextResponse.json({ error: 'Message must be 1–5000 characters' }, { status: 400 });
    await q("insert into portal_messages(client_id,project_id,portal_user_id,sender_kind,body) values($1,$2,$3,'client',$4)", [user.client_id, projectId, user.id, body]);
  } else if (action === 'change_request') {
    const title = String(form.get('title') ?? '').trim();
    const description = String(form.get('description') ?? '').trim();
    const priority = String(form.get('priority') ?? 'normal');
    if (!title || title.length > 160 || !description || description.length > 5000 || !['low','normal','high'].includes(priority)) return NextResponse.json({ error: 'Check the request details' }, { status: 400 });
    await q('insert into change_requests(client_id,project_id,portal_user_id,title,description,priority) values($1,$2,$3,$4,$5,$6)', [user.client_id, projectId, user.id, title, description, priority]);
  } else {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
  return NextResponse.redirect(new URL('/portal?sent=1', req.url), 303);
}
