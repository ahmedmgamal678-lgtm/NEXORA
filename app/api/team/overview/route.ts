import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
export const dynamic = 'force-dynamic';
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  if (user.role === 'member') return NextResponse.json({ error: 'Not allowed' }, { status: 403 });
  const [people, workload, skills] = await Promise.all([
    q(`select u.id,u.name,u.job_title,u.is_contractor,u.weekly_capacity_hours,
      count(distinct t.id) filter (where t.done=false and t.archived_at is null)::int as open_tasks,
      count(distinct t.id) filter (where t.done=false and t.due_date < current_date and t.archived_at is null)::int as overdue_tasks,
      coalesce((select sum(w.hours) from task_work_logs w where w.user_id=u.id and w.work_date >= current_date - interval '7 days'),0)::numeric(8,2) as hours_logged_7d
      from users u left join tasks t on t.assignee_id=u.id where u.active=true group by u.id order by u.name`),
    q(`select coalesce(sum(estimated_hours),0)::numeric(10,2) as estimated_open_hours,
      count(*) filter (where done=false and archived_at is null)::int as open_tasks,
      count(*) filter (where done=false and due_date < current_date and archived_at is null)::int as overdue_tasks from tasks`),
    q(`select s.skill,count(distinct s.user_id)::int as people from team_skills s join users u on u.id=s.user_id where u.active=true group by s.skill order by people desc,s.skill asc limit 30`)
  ]);
  return NextResponse.json({ people, workload: workload[0], skills });
}
