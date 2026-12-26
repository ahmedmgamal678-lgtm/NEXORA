import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import ClientWorkspace from './client-workspace';
export const dynamic='force-dynamic';
export default async function ClientDetail({params}:{params:Promise<{id:string}>}) {
 const user=await currentUser(); if(!user) redirect('/login'); if(!['admin','manager'].includes(user.role)) redirect('/');
 const id=Number((await params).id); if(!Number.isInteger(id)||id<1) notFound();
 const [clients,projects,tasks,messages,documents,contracts,transactions,activity,notes]=await Promise.all([
  q('select id,name,business_type,email,phone,status,created_at from clients where id=$1 and archived_at is null',[id]),
  q('select p.id,p.name,p.category,p.status,p.progress,p.deadline,count(t.id)::int task_count,count(t.id) filter(where t.done)::int completed from projects p left join tasks t on t.project_id=p.id and t.archived_at is null where p.client_id=$1 and p.archived_at is null group by p.id order by p.created_at desc',[id]),
  q('select t.id,t.title,t.done,t.due_date,u.name assignee,p.name project_name from tasks t join projects p on p.id=t.project_id left join users u on u.id=t.assignee_id where p.client_id=$1 and t.archived_at is null order by t.done,t.due_date nulls last,t.id desc',[id]),
  q('select m.id,m.project_id,m.body,m.sender_kind,m.created_at,p.name project_name from portal_messages m join projects p on p.id=m.project_id where m.client_id=$1 order by m.created_at asc limit 500',[id]),
  q('select d.id,d.name,d.category,d.shared_with_client,d.created_at,p.name project_name from documents d left join projects p on p.id=d.project_id where d.client_id=$1 and d.archived_at is null order by d.created_at desc',[id]),
  q('select id,reference,title,amount,status,created_at from contracts where client_id=$1 and archived_at is null order by created_at desc',[id]),
  q(`select i.id,i.project_id,'income'::text type,i.amount,case when coalesce(paid.total_paid,0)>=i.amount then 'paid' else i.status end status,i.due_on as paid_on,coalesce(p.name,'General invoice') project_name from invoices i left join projects p on p.id=i.project_id left join (select invoice_id,sum(amount) total_paid from payments where voided_at is null group by invoice_id) paid on paid.invoice_id=i.id where i.client_id=$1 and i.status<>'void' union all select e.id,e.project_id,'expense'::text type,e.amount,e.status,e.paid_on,coalesce(p.name,'Project expense') project_name from expenses e join projects p on p.id=e.project_id where p.client_id=$1 and e.voided_at is null order by paid_on desc nulls last,id desc`,[id]),
  q(`select a.id,a.summary,a.entity_table,a.entity_id,a.created_at,coalesce(u.name,pu.name,case when a.actor_kind='system' then 'System' end,'Unknown') actor_name from client_activity a left join users u on a.actor_kind='staff' and u.id=a.actor_id left join client_portal_users pu on a.actor_kind='client' and pu.id=a.actor_id where a.client_id=$1 order by a.created_at desc,a.id desc limit 200`,[id]),
  q('select n.id,n.body,n.created_at,u.name author from client_notes n left join users u on u.id=n.author_id where n.client_id=$1 and n.archived_at is null order by n.created_at desc limit 100',[id]),
 ]);
 const client=clients[0]; if(!client) notFound();
 return <div className="shell"><aside><div className="brand"><b>N</b><strong>NEXORA</strong><small>Beyond Ideas. Building the Future.</small></div><nav><a href="/">⌂　Dashboard</a><a href="/clients" aria-current="page">👥　Clients</a><a href="/workspace/projects">💼　Projects</a><a href="/workspace/communication">✉　Communication</a><a href="/workspace/contracts">✎　Contracts</a><a href="/workspace/documents">▧　Documents</a></nav><div className="me"><div><strong>{user.name}</strong><small>{user.role}</small></div><form method="post" action="/api/auth/logout"><button>Sign out</button></form></div></aside><main><ClientWorkspace client={client} projects={projects} tasks={tasks} messages={messages} documents={documents} contracts={contracts} transactions={transactions} activity={activity} notes={notes}/><footer><span>NEXORA © {new Date().getFullYear()}</span><span className="motto">Beyond ideas. Building the future.</span><span>Client workspace</span></footer></main></div>;
}
