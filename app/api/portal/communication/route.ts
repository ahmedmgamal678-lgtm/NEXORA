import { NextRequest, NextResponse } from 'next/server';
import { currentPortalUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
import { enqueueAndDispatchNotificationEmails } from '@/lib/notification-email';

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
  const project = (await q('select p.id,p.name,c.name as client_name from projects p join clients c on c.id=p.client_id where p.id=$1 and p.client_id=$2 and p.archived_at is null', [projectId, user.client_id]))[0];
  if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  let submittedId: number;
  let notificationTitle: string;
  let notificationMessage: string;
  if (action === 'message') {
    const body = String(form.get('body') ?? '').trim();
    if (!body || body.length > 5000) return NextResponse.json({ error: 'Message must be 1–5000 characters' }, { status: 400 });
    const inserted = (await q("insert into portal_messages(client_id,project_id,portal_user_id,sender_kind,body) values($1,$2,$3,'client',$4) returning id", [user.client_id, projectId, user.id, body]))[0];
    submittedId = inserted.id;
    notificationTitle = 'New client message';
    notificationMessage = project.client_name + ' sent a message about ' + project.name + '.';
  } else if (action === 'change_request') {
    const title = String(form.get('title') ?? '').trim();
    const description = String(form.get('description') ?? '').trim();
    const priority = String(form.get('priority') ?? 'normal');
    if (!title || title.length > 160 || !description || description.length > 5000 || !['low','normal','high'].includes(priority)) return NextResponse.json({ error: 'Check the request details' }, { status: 400 });
    const inserted = (await q('insert into change_requests(client_id,project_id,portal_user_id,title,description,priority) values($1,$2,$3,$4,$5,$6) returning id', [user.client_id, projectId, user.id, title, description, priority]))[0];
    submittedId = inserted.id;
    notificationTitle = 'New client request';
    notificationMessage = project.client_name + ' submitted “' + title + '” for ' + project.name + '. Priority: ' + priority + '.';
  } else {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }
  const admins = await q(\
    'insert into notifications(user_id,kind,title,message,href,dedupe_key) ' +
    'select id,$1,$2,$3,$4,$5 from users where role=\'admin\' and active=true ' +
    'on conflict(user_id,dedupe_key) do nothing returning user_id',
    [action === 'message' ? 'client_message' : 'client_request', notificationTitle, notificationMessage, '/workspace/communication', 'portal:' + action + ':' + submittedId]
  );
  await Promise.all(admins.map(async (admin: { user_id: number }) => {
    try { await enqueueAndDispatchNotificationEmails(admin.user_id); }
    catch (error) { console.error('Unable to dispatch client submission email', error); }
  }));
  return NextResponse.redirect(new URL('/portal?sent=1', req.url), 303);
}
