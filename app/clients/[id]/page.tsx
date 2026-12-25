import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { formatDate,getWorkspaceSettings } from '@/lib/workspace-settings';
export const dynamic='force-dynamic';
export default async function ClientDetail({params}:{params:Promise<{id:string}>}) {
 const user=await currentUser(); if(!user) redirect('/login'); if(!['admin','manager'].includes(user.role)) redirect('/');
 const id=Number((await params).id); if(!Number.isInteger(id)||id<1) notFound();
 const [clients,projects,notes]=await Promise.all([
  q('select id,name,business_type,email,phone,status,created_at from clients where id=$1 and archived_at is null',[id]),
  q('select p.id,p.name,p.category,p.status,p.progress,p.deadline,count(t.id)::int task_count,count(t.id) filter(where t.done)::int completed from projects p left join tasks t on t.project_id=p.id and t.archived_at is null where p.client_id=$1 and p.archived_at is null group by p.id order by p.created_at desc',[id]),
  q('select n.id,n.body,n.created_at,u.name author from client_notes n left join users u on u.id=n.author_id where n.client_id=$1 and n.archived_at is null order by n.created_at desc limit 30',[id]),
 ]);
 const c=clients[0]; if(!c) notFound();
 const settings=await getWorkspaceSettings();
 return <div className="shell"><aside><div className="brand"><b>N</b><strong>NEXORA</strong><small>Beyond Ideas. Building the Future.</small></div><nav><a href="/">⌂　Dashboard</a><a href="/clients" aria-current="page">👥　Clients</a><a href="/workspace/projects">💼　Projects</a><a href="/workspace/communication">✉　Communication</a></nav><div className="me"><strong>{user.name}</strong><small>{user.role}</small><form method="post" action="/api/auth/logout"><button>Sign out</button></form></div></aside><main><p><a href="/clients">← Back to clients</a></p><header><h1>{c.name}</h1><p>{c.business_type||'Client'} · NXR-{String(c.id).padStart(4,'0')} · {c.status} · Added {formatDate(c.created_at,settings)}</p></header>
 <div className="kpis"><section className="card"><small>Email</small><h3>{c.email||'Not provided'}</h3></section><section className="card"><small>Phone</small><h3>{c.phone||'Not provided'}</h3></section><section className="card"><small>Projects</small><h3>{projects.length}</h3></section></div>
 <section className="card" style={{marginTop:18}}><h2>Projects</h2>{projects.length?<div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse'}}><thead><tr>{['Project','Category','Status','Progress','Tasks','Deadline'].map(x=><th key={x} style={{textAlign:'left',padding:10}}>{x}</th>)}</tr></thead><tbody>{projects.map((p:any)=><tr key={p.id}><td style={{padding:10}}><a href={`/workspace/projects/${p.id}`}>{p.name}</a></td><td>{p.category||'—'}</td><td>{p.status}</td><td>{p.progress??0}%</td><td>{p.completed}/{p.task_count}</td><td>{p.deadline?formatDate(p.deadline,settings):'—'}</td></tr>)}</tbody></table></div>:<p className="empty">No projects linked to this client yet.</p>}</section>
 <section className="card" style={{marginTop:18}}><h2>Client notes</h2>{notes.length?notes.map((n:any)=><article key={n.id} style={{padding:'12px 0',borderBottom:'1px solid #292541'}}><p style={{whiteSpace:'pre-wrap'}}>{n.body}</p><small>{n.author||'Team'} · {new Date(n.created_at).toLocaleString()}</small></article>):<p className="empty">No client notes recorded.</p>}</section><footer><span>NEXORA © {new Date().getFullYear()}</span><span>Client workspace</span></footer></main></div>
}
