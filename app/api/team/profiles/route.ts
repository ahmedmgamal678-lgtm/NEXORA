import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { pool, q } from '@/lib/db';

export const dynamic = 'force-dynamic';
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

export async function GET() {
  const actor = await currentUser();
  if (!actor) return fail('Authentication required', 401);
  if (actor.role === 'member') return fail('Not allowed', 403);
  const [people, skills, logs, tasks] = await Promise.all([
    q(`select id,name,email,job_title,is_contractor,weekly_capacity_hours from users where active=true order by name`),
    q(`select s.id,s.user_id,u.name as user_name,s.skill,s.proficiency,s.created_at from team_skills s join users u on u.id=s.user_id where u.active=true order by u.name,s.skill`),
    q(`select w.id,w.task_id,t.title as task_title,w.user_id,u.name as user_name,w.work_date,w.hours,w.notes,w.created_at from task_work_logs w join tasks t on t.id=w.task_id join users u on u.id=w.user_id order by w.work_date desc,w.id desc limit 100`),
    q(`select t.id,t.title,p.name as project_name,t.assignee_id,u.name as assignee_name from tasks t join projects p on p.id=t.project_id left join users u on u.id=t.assignee_id where t.archived_at is null order by t.id desc limit 300`)
  ]);
  return NextResponse.json({ people, skills, logs, tasks });
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).host !== request.headers.get('host')) return fail('Cross-site request', 403); }
    catch { return fail('Invalid request origin', 403); }
  }
  const actor = await currentUser();
  if (!actor) return fail('Authentication required', 401);
  if (actor.role === 'member') return fail('Not allowed', 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !['skill', 'worklog'].includes(String(body.kind))) return fail('Invalid request');

  if (body.kind === 'skill') {
    const userId = Number(body.user_id);
    const skill = typeof body.skill === 'string' ? body.skill.trim() : '';
    const proficiency = String(body.proficiency || 'intermediate');
    if (!Number.isSafeInteger(userId) || userId < 1) return fail('Choose a valid team member');
    if (skill.length < 2 || skill.length > 100) return fail('Skill must be between 2 and 100 characters');
    if (!['beginner','intermediate','advanced','expert'].includes(proficiency)) return fail('Invalid proficiency');
    const client = await pool.connect();
    try {
      await client.query('begin');
      await client.query("select set_config('app.user_id',$1,true)", [String(actor.id)]);
      const rows = await client.query(`insert into team_skills(user_id,skill,proficiency) select id,$2,$3 from users where id=$1 and active=true returning id,user_id,skill,proficiency`, [userId,skill,proficiency]);
      if (!rows.rowCount) { await client.query('rollback'); return fail('Active team member not found', 404); }
      await client.query('commit');
      return NextResponse.json(rows.rows[0], { status: 201 });
    } catch (error) {
      await client.query('rollback');
      if ((error as { code?: string }).code === '23505') return fail('This skill is already recorded for this member', 409);
      throw error;
    } finally { client.release(); }
  }

  const taskId = Number(body.task_id);
  const userId = Number(body.user_id);
  const hours = Number(body.hours);
  const workDate = typeof body.work_date === 'string' ? body.work_date : '';
  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  if (!Number.isSafeInteger(taskId) || taskId < 1 || !Number.isSafeInteger(userId) || userId < 1) return fail('Choose a valid task and team member');
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) return fail('Hours must be greater than 0 and no more than 24');
  const parsedWorkDate = /^\\d{4}-\\d{2}-\\d{2}$/.test(workDate) ? new Date(`${workDate}T00:00:00Z`) : null;
  if (!parsedWorkDate || Number.isNaN(parsedWorkDate.getTime()) || parsedWorkDate.toISOString().slice(0, 10) !== workDate) return fail('Choose a valid work date');
  if (notes.length > 1000) return fail('Notes are too long');
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query("select set_config('app.user_id',$1,true)", [String(actor.id)]);
    const allowed = await client.query(`select t.id from tasks t join users u on u.id=$2 and u.active=true where t.id=$1 and t.archived_at is null and (t.assignee_id=$2 or $3='admin' or $3='manager')`, [taskId,userId,actor.role]);
    if (!allowed.rowCount) { await client.query('rollback'); return fail('Task or team member not found, or task is not assigned to this member', 404); }
    const rows = await client.query(`insert into task_work_logs(task_id,user_id,work_date,hours,notes) values($1,$2,$3,$4,$5) returning id,task_id,user_id,work_date,hours,notes`, [taskId,userId,workDate,hours,notes || null]);
    await client.query('commit');
    return NextResponse.json(rows.rows[0], { status: 201 });
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally { client.release(); }
}
