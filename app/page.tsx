import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { dashboard } from '@/lib/data';
export const dynamic = 'force-dynamic';
const NAV = [['Dashboard','⌂','/'],['Clients','👥','/clients'],['Sales & Leads','◉','/workspace/leads'],['Projects','💼','/workspace/projects'],['Tasks','✓','/workspace/tasks'],['Team','👪','/workspace/team'],['Contracts','✎','/workspace/contracts'],['Finance','💳','/workspace/finance'],['Quality Control','🛡','/workspace/quality'],['Documents','📁','/workspace/documents'],['Notifications','♧','/workspace/notifications'],['Reports','📊','/workspace/reports'],['Audit Log','◷','/workspace/audit'],['Active Sessions','⌘','/workspace/sessions'],['Settings','⚙','/workspace/settings'],['Client Portal Accounts','♙','/workspace/portal-accounts']];
const STATUS: Record<string,[string,string]> = { planning:['Planning','#e879f9'], in_progress:['In Progress','#9333ea'], review:['Review','#3b82f6'], pending:['Pending','#22c55e'], delivered:['Delivered','#f59e0b'], cancelled:['Cancelled','#6b7280'] };
function Panel({ title, className = '', children }: { title: string; className?: string; children: React.ReactNode }) {
  return <section className={'card ' + className}><h2>{title}</h2>{children}</section>;
}
const Empty = ({ t }: { t: string }) => <p className="empty">{t}</p>;
export default async function Page() {
  const user = await currentUser();
  if (!user) redirect('/login');
  const money = user.role === 'admin';
  const d = await dashboard(money, user.role === 'member' ? user.id : null);
  const max = Math.max(1, ...d.months.flatMap(m => [m.revenue, m.expenses]));
  const pts = (k: string) => d.months.map((m, i) => `${50 + i * 108},${190 - (m[k] / max) * 170}`).join(' ');
  let at = 0;
  const donut = d.status.map(s => `${STATUS[s.status][1]} ${at}% ${(at += (s.n / d.projects) * 100)}%`).join(',') || '#2a2745 0 100%';
  const kpis = [['Total Clients', d.clients, '👥', '#9333ea'], ['Total Projects', d.projects, '💼', '#3b82f6'], ['Completed Projects', d.completed, '✓', '#22c55e'],
    ...(money ? [['Total Revenue', 'EGP ' + d.revenue.toLocaleString('en-US'), '👛', '#f59e0b']] : [])];
  return <div className="shell">
    <aside>
      <div className="brand"><b>N</b><strong>NEXORA</strong><small>Beyond Ideas. Building the Future.</small></div>
      <nav>{NAV.filter(([n]) => n !== 'Client Portal Accounts' || user.role === 'admin').map(([n, i, href], x) => href === '/' ? <a key={n} href={href} aria-current="page"><i>{i}</i>{n}</a> : ['Clients','Sales & Leads','Projects','Tasks','Team','Contracts','Finance','Quality Control','Documents','Notifications','Reports','Audit Log','Active Sessions','Settings','Client Portal Accounts'].includes(n) ? <a key={n} href={href}><i>{i}</i>{n}</a> : <span key={n} title="Not built yet"><i>{i}</i>{n}<em>Soon</em></span>)}</nav>
      <div className="promo"><strong>NEXORA</strong>Your Business<br />Growth Partner</div>
      <form className="me" method="post" action="/api/auth/logout"><div><strong>{user.name}</strong><small>{user.role}</small></div><button>Sign out</button></form>
    </aside>
    <main>
      <header><h1>NEXORA <span>Management System</span></h1><p>One System. Complete Control.</p></header>
      <div className="kpis">{kpis.map(([label, v, icon, c]) => <div className="card kpi" key={label} style={{ '--c': c } as React.CSSProperties}><i>{icon}</i><div><b>{v}</b><small>{label}</small></div></div>)}</div>
      <div className={'row mid' + (money ? '' : ' nomoney')}>
        {money && <Panel title="Business Performance">
          <div className="legend"><span style={{ color: '#a855f7' }}>● Revenue</span><span style={{ color: '#a5a3c7' }}>● Expenses</span><span>Last 6 months, EGP</span></div>
          <svg viewBox="0 0 620 215" role="img" aria-label="Revenue and expenses for the last six months">
            {[0, 1, 2, 3, 4].map(i => <g key={i}><line x1="50" x2="590" y1={190 - i * 42.5} y2={190 - i * 42.5} /><text x="40" y={194 - i * 42.5} textAnchor="end">{Intl.NumberFormat('en', { notation: 'compact' }).format(d.months.some(m => m.revenue || m.expenses) ? (max * i) / 4 : i * 100000)}</text></g>)}
            {[['revenue', '#9333ea'], ['expenses', '#a5a3c7']].map(([k, c]) => <g key={k}><polygon points={`50,190 ${pts(k)} 590,190`} fill={c} opacity=".13" /><polyline points={pts(k)} fill="none" stroke={c} strokeWidth="2.5" /></g>)}
            {d.months.map((m, i) => <text key={m.label} x={50 + i * 108} y="210" textAnchor="middle">{m.label}</text>)}
          </svg></Panel>}
        <Panel title="Project Status"><div className="status"><div className="donut" style={{ background: `conic-gradient(${donut})` }}><div><b>{d.projects}</b>Total</div></div>
          <ul>{Object.entries(STATUS).map(([k, [label, c]]) => { const n = d.status.find(s => s.status === k)?.n ?? 0; return <li key={k}><span style={{ color: c }}>●</span>{label}<em>{n}</em></li>; })}</ul></div></Panel>
        <Panel title="Upcoming Tasks">{d.tasks.length ? <ul>{d.tasks.map(t => <li key={t.id}><span>●</span><div>{t.title}<small>Project #NXR-{String(t.project_id).padStart(4, '0')} • {t.due ?? 'No date'}</small></div></li>)}</ul> : <Empty t="No open tasks." />}</Panel>
      </div>
      <div className="row low">
        <Panel title="Recent Projects">{d.recent.length ? <ul>{d.recent.map(p => <li key={p.id}><div>{p.name}<small>{p.category}</small></div><mark style={{ '--c': STATUS[p.status][1] } as React.CSSProperties}>{STATUS[p.status][0]}</mark><progress max="100" value={p.progress} /><em>{p.progress}%</em></li>)}</ul> : <Empty t="No projects yet." />}</Panel>
        <Panel title="Top Clients">{d.top.length ? <ul>{d.top.map(c => <li key={c.name}><b className="av">{c.name[0]}</b><div>{c.name}<small>{c.n} projects</small></div></li>)}</ul> : <Empty t="No clients with projects yet." />}</Panel>
        <Panel title="Activity Feed">{d.feed.length ? <ul>{d.feed.map(a => <li key={a.id}><span>●</span><div><small>{a.at}</small>{a.message}</div></li>)}</ul> : <Empty t="No activity yet." />}</Panel>
      </div>
      <footer><span>NEXORA © {new Date().getFullYear()}</span><span className="motto">Beyond ideas. Building the future.</span><span>v0.1.0</span></footer>
    </main>
  </div>;
}
