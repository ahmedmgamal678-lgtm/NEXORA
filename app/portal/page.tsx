import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';
import { q } from '@/lib/db';
import PortalWorkspace from './portal-workspace';
export const dynamic = 'force-dynamic';
export default async function PortalHome({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
 const params=await searchParams;
 const user=await currentPortalUser();
 if(!user) redirect('/portal/login');
 const [projects,invoices,documents,contracts,messages,changeRequests]=await Promise.all([
  q(`select id,name,status,progress,deadline from projects where client_id=$1 and archived_at is null order by id desc`,[user.client_id]),
  q(`select i.id,i.number,i.amount,i.status,i.due_on,coalesce(b.paid,0) paid,b.outstanding from invoices i left join invoice_balances b on b.id=i.id where i.client_id=$1 and i.status='issued' order by i.id desc`,[user.client_id]),
  q(`select distinct d.id,d.name,d.category,d.created_at from documents d left join projects p on p.id=d.project_id where (d.client_id=$1 or p.client_id=$1) and d.archived_at is null and d.shared_with_client=true order by d.id desc`,[user.client_id]),
  q(`select id,reference,title,amount,status,sent_on,expires_on from contracts where client_id=$1 and archived_at is null order by id desc`,[user.client_id]),
  q(`select m.id,m.project_id,p.name project_name,m.sender_kind,m.body,m.created_at from portal_messages m join projects p on p.id=m.project_id where m.client_id=$1 order by m.created_at desc limit 100`,[user.client_id]),
  q(`select r.id,r.project_id,p.name project_name,r.title,r.description,r.priority,r.status,r.client_response,r.created_at from change_requests r join projects p on p.id=r.project_id where r.client_id=$1 order by r.created_at desc limit 100`,[user.client_id])
 ]);
 return <PortalWorkspace user={{name:user.name}} projects={projects} invoices={invoices} documents={documents} contracts={contracts} messages={messages} changeRequests={changeRequests} sent={Boolean(params.sent)}/>;
}