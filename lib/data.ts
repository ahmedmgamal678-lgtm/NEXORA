import { q } from './db';
export async function dashboard(money: boolean, only: number | null) {
  // only = a member's id: they see their assigned work and nothing else
  const mine = (p: string) => `${p}.archived_at is null and ($1::int is null or exists(select 1 from project_members m where m.project_id=${p}.id and m.user_id=$1) or exists(select 1 from tasks k where k.project_id=${p}.id and k.assignee_id=$1))`;
  const [counts, status, tasks, recent, top, feed, months] = await Promise.all([
    q(`select (select count(distinct c.id)::int from clients c left join projects x on x.client_id=c.id where c.archived_at is null and ($1::int is null or (${mine('x')}))) clients,
       count(*)::int projects, count(*) filter(where status='delivered')::int completed,
       (select coalesce(sum(amount),0)::float from payments where voided_at is null and $2) revenue from projects p where ${mine('p')}`, [only, money]),
    q(`select status, count(*)::int n from projects p where ${mine('p')} group by status`, [only]),
    q(`select t.id,t.title,t.project_id,to_char(t.due_date,'Mon DD') due from tasks t join projects p on p.id=t.project_id where not done and t.archived_at is null and p.archived_at is null and ($1::int is null or t.assignee_id=$1) order by due_date nulls last limit 4`, [only]),
    q(`select id,name,category,status,progress from projects p where ${mine('p')} order by created_at desc limit 4`, [only]),
    q(`select c.name, count(p.id)::int n from clients c join projects p on p.client_id=c.id where c.archived_at is null and ${mine('p')} group by c.id order by n desc limit 4`, [only]),
    q(`select id,message,to_char(created_at,'Mon DD, HH24:MI') at from activity where $1::int is null order by created_at desc limit 4`, [only]),
    money ? q(`with f as (select received_on d, amount revenue, 0 expenses from payments where voided_at is null
       union all select paid_on, 0, amount from expenses where status='paid' and voided_at is null)
       select to_char(m,'Mon') label, coalesce(sum(revenue),0)::float revenue, coalesce(sum(expenses),0)::float expenses
       from generate_series(date_trunc('month',current_date)-interval '5 months', date_trunc('month',current_date), '1 month') m
       left join f on date_trunc('month',f.d)=m group by m order by m`) : Promise.resolve([]),
  ]);
  const c = counts[0] as { clients: number; projects: number; completed: number; revenue: number };
  return { ...c, status, tasks, recent, top, feed, months };
}
