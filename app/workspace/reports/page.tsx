import {redirect} from 'next/navigation';
import {currentUser} from '@/lib/auth';
import {q} from '@/lib/db';
import {formatMoney,getWorkspaceSettings} from '@/lib/workspace-settings';
export const dynamic='force-dynamic';
const Card=({title,value,sub}:{title:string;value:string|number;sub?:string})=><section className="card"><small>{title}</small><h2 style={{fontSize:26,marginTop:8}}>{value}</h2>{sub&&<small>{sub}</small>}</section>;
export default async function ReportsPage(){
 const user=await currentUser();if(!user)redirect('/login');
 const [clients,leads,projects,tasks,leadStages,projectStages,taskStats]=await Promise.all([
  q("select count(*)::int n from clients where archived_at is null"),
  q("select count(*)::int n from leads where archived_at is null"),
  q("select count(*)::int n from projects where archived_at is null"),
  q("select count(*)::int n from tasks where archived_at is null"),
  q("select stage,count(*)::int n from leads where archived_at is null group by stage order by stage"),
  q("select status,count(*)::int n from projects where archived_at is null group by status order by status"),
  q("select count(*) filter(where done)::int completed,count(*) filter(where not done)::int open,count(*) filter(where not done and due_date<current_date)::int overdue from tasks where archived_at is null")
 ]);
 const admin=user.role==='admin';
 const managerOrAdmin=['admin','manager'].includes(user.role);
 const settings=await getWorkspaceSettings();
 const money=(v:unknown)=>formatMoney(v,settings.currency);
 const [financial,months]=admin?await Promise.all([
  q("select coalesce(sum(paid),0) received,coalesce(sum(outstanding),0) outstanding from invoice_balances where status='issued'"),
  q("select to_char(m,'Mon YYYY') label,coalesce((select sum(p.amount) from payments p join invoices i on i.id=p.invoice_id where p.voided_at is null and date_trunc('month',p.received_on)=m),0) revenue,coalesce((select sum(e.amount) from expenses e where e.voided_at is null and e.status='paid' and date_trunc('month',e.paid_on)=m),0) expenses from generate_series(date_trunc('month',current_date)-interval '5 months',date_trunc('month',current_date),interval '1 month') m order by m")
 ]):[[],[]];
 const sum=(rows:any[],key:string)=>rows.reduce((a,r)=>a+Number(r[key]||0),0);
 return <div className="shell"><aside><div className="brand"><b>N</b><strong>NEXORA</strong><small>Beyond Ideas. Building the Future.</small></div><nav>{[['/','⌂','Dashboard'],['/clients','👥','Clients'],['/workspace/leads','◉','Sales & Leads'],['/workspace/projects','💼','Projects'],['/workspace/tasks','✓','Tasks'],['/workspace/team','♙','Team'],['/workspace/invoices','▤','Finance'],['/workspace/quality','🛡','Quality Control'],['/workspace/documents','▧','Documents'],['/workspace/notifications','♧','Notifications'],['/workspace/reports','▤','Reports'],...(admin?[['/workspace/audit','◷','Audit Log'],['/workspace/settings','⚙','Settings']]:[])].map(([h,i,t])=><a key={h} href={h} aria-current={h==='/workspace/reports'?'page':undefined}><i>{i}</i>{t}</a>)}</nav><div className="me"><strong>{user.name}</strong><small>{user.role}</small><form method="post" action="/api/auth/logout"><button>Sign out</button></form></div></aside><main><header><h1>Reports & Analytics</h1><p>Live operational insights from your NEXORA database.</p></header>
 <div className="kpis"><Card title="Clients" value={clients[0]?.n??0}/><Card title="Leads" value={leads[0]?.n??0}/><Card title="Projects" value={projects[0]?.n??0}/><Card title="Tasks" value={tasks[0]?.n??0}/></div>
 <div className="row" style={{gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))'}}><section className="card"><h2>Sales Pipeline</h2>{leadStages.length?leadStages.map((r:any)=><div key={r.stage} style={{display:'flex',justifyContent:'space-between',padding:'10px 0',borderBottom:'1px solid #292541'}}><span>{String(r.stage).replaceAll('_',' ')}</span><b>{r.n}</b></div>):<p className="empty">No lead data yet.</p>}</section><section className="card"><h2>Project Status</h2>{projectStages.length?projectStages.map((r:any)=><div key={r.status} style={{display:'flex',justifyContent:'space-between',padding:'10px 0',borderBottom:'1px solid #292541'}}><span>{String(r.status).replaceAll('_',' ')}</span><b>{r.n}</b></div>):<p className="empty">No project data yet.</p>}</section><section className="card"><h2>Task Performance</h2><div style={{display:'grid',gap:12}}><Card title="Completed" value={taskStats[0]?.completed??0}/><Card title="Open" value={taskStats[0]?.open??0}/><Card title="Overdue" value={taskStats[0]?.overdue??0}/></div></section></div>
 {admin&&<><h2 style={{margin:'22px 0 12px'}}>Financial Overview</h2><div className="kpis"><Card title="Payments received" value={money(financial[0]?.received)}/><Card title="Outstanding invoices" value={money(financial[0]?.outstanding)}/><Card title="Six-month revenue" value={money(sum(months,'revenue'))}/><Card title="Six-month expenses" value={money(sum(months,'expenses'))}/></div><section className="card"><h2>Monthly Cash Flow</h2>{months.map((r:any)=><div key={r.label} style={{display:'grid',gridTemplateColumns:'100px 1fr 1fr',gap:12,padding:'10px 0',borderBottom:'1px solid #292541'}}><b>{r.label}</b><span style={{color:'#c4b5fd'}}>Received: {money(r.revenue)}</span><span>Expenses: {money(r.expenses)}</span></div>)}</section></>}
 <section className="card" style={{marginTop:18}}><h2>Export reports</h2><p className="empty">Download current records as UTF-8 CSV files compatible with Excel.</p><div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:12}}>{[['tasks',user.role==='member'?'My Tasks':'Tasks'],...(managerOrAdmin?[['clients','Clients'],['leads','Leads'],['projects','Projects']]:[]),...(admin?[['finance','Finance']]:[])].map(([key,label])=><a key={key} href={`/api/reports/export?type=${key}`} className="button" style={{display:'inline-block',padding:'9px 13px',borderRadius:8,background:'#6d4aff',color:'white',textDecoration:'none'}}>{label} CSV ↓</a>)}</div></section>
 <p className="empty" style={{marginTop:12}}>Reports use live database records. Financial information is visible to administrators only.</p><footer><span>NEXORA © {new Date().getFullYear()}</span><span>Management System</span></footer></main></div>
}
