import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';
import { q } from '@/lib/db';
import PortalTabs from './portal-tabs';

export const dynamic = 'force-dynamic';

export default async function PortalHome({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const params = await searchParams;
  const user = await currentPortalUser();
  if (!user) redirect('/portal/login');

  const [projects, invoices, documents, contracts, messages, changeRequests] = await Promise.all([
    q(`select id,name,status,progress,deadline from projects where client_id=$1 and archived_at is null order by id desc`, [user.client_id]),
    q(`select i.id,i.number,i.amount,i.status,i.due_on,coalesce(b.paid,0) paid,b.outstanding from invoices i left join invoice_balances b on b.id=i.id where i.client_id=$1 and i.status='issued' order by i.id desc`, [user.client_id]),
    q(`select distinct d.id,d.name,d.category,d.created_at from documents d left join projects p on p.id=d.project_id where (d.client_id=$1 or p.client_id=$1) and d.archived_at is null and d.shared_with_client=true order by d.id desc`, [user.client_id]),
    q(`select id,reference,title,amount,status,sent_on,expires_on from contracts where client_id=$1 and archived_at is null order by id desc`, [user.client_id]),
    q(`select m.id,m.project_id,p.name project_name,m.sender_kind,m.body,m.created_at from portal_messages m join projects p on p.id=m.project_id where m.client_id=$1 order by m.created_at desc limit 100`, [user.client_id]),
    q(`select r.id,r.project_id,p.name project_name,r.title,r.description,r.priority,r.status,r.client_response,r.created_at from change_requests r join projects p on p.id=r.project_id where r.client_id=$1 order by r.created_at desc limit 100`, [user.client_id])
  ]);

  const panel = (title: string, rows: Record<string, unknown>[], fields: string[]) => (
    <section className="card" style={{ marginBottom: 18 }}>
      <h2>{title}</h2>
      {rows.length ? <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{fields.map(f => <th key={f} style={{ textAlign: 'left', padding: 10, borderBottom: '1px solid #393451' }}>{f.replaceAll('_', ' ')}</th>)}</tr></thead>
          <tbody>{rows.map((r, i) => <tr key={String(r.id ?? i)}>{fields.map(f => <td key={f} style={{ padding: 10, borderBottom: '1px solid #292541' }}>{String(r[f] ?? '—')}</td>)}</tr>)}</tbody>
        </table>
      </div> : <p className="empty">No {title.toLowerCase()} to display yet.</p>}
    </section>
  );

  const overview = (
    <>
      <section className="card" style={{ marginBottom: 18 }}>
        <h2>Welcome to your workspace</h2>
        <p>Track your projects, talk to the NEXORA team, review files, and follow payments from one place.</p>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginTop: 18 }}>
          {[['Projects', projects.length], ['Unread area · Messages', messages.length], ['Shared files', documents.length], ['Change requests', changeRequests.length]].map(([label, value]) => (
            <div key={String(label)} style={{ background: '#171525', border: '1px solid #393451', borderRadius: 14, padding: 16 }}>
              <div style={{ color: '#aaa4c2', fontSize: 13 }}>{label}</div>
              <strong style={{ display: 'block', fontSize: 26, marginTop: 6 }}>{value}</strong>
            </div>
          ))}
        </div>
      </section>
      {panel('Your Projects', projects, ['name', 'status', 'progress', 'deadline'])}
    </>
  );

  const projectContent = (
    <>
      {panel('Projects', projects, ['name', 'status', 'progress', 'deadline'])}
      {projects.length ? <section className="card"><h2>Contact us about a project</h2>
        {projects.map((project: any) => <form key={project.id} action="/api/portal/communication" method="post" style={{ display: 'grid', gap: 8, padding: '12px 0', borderBottom: '1px solid #292541' }}>
          <input type="hidden" name="action" value="message" />
          <input type="hidden" name="project_id" value={String(project.id)} />
          <strong>{String(project.name)}</strong>
          <textarea name="body" required maxLength={5000} rows={3} placeholder="Write a message to the NEXORA team" style={{ width: '100%', marginTop: 6 }} />
          <button type="submit">Send message</button>
        </form>)}
      </section> : null}
    </>
  );

  const messageContent = (
    <>
      <section className="card" style={{ marginBottom: 18 }}>
        <h2>Messages</h2>
        {messages.length ? [...messages].reverse().map((m: any) => {
          const fromClient = m.sender_kind === 'client';
          return <div key={m.id} style={{ display: 'flex', justifyContent: fromClient ? 'flex-end' : 'flex-start', margin: '14px 0' }}>
            <article style={{ maxWidth: 'min(82%,680px)', padding: '12px 16px', borderRadius: fromClient ? '16px 16px 4px 16px' : '16px 16px 16px 4px', background: fromClient ? 'linear-gradient(135deg,#7045c5,#4d328f)' : '#211e32', border: '1px solid #393451' }}>
              <strong style={{ fontSize: 13 }}>{fromClient ? 'You' : 'NEXORA'} · {String(m.project_name)}</strong>
              <p style={{ whiteSpace: 'pre-wrap', margin: '7px 0' }}>{String(m.body)}</p>
              <small style={{ opacity: .72 }}>{new Date(m.created_at).toLocaleString()}</small>
            </article>
          </div>;
        }) : <p className="empty">No messages yet. Send a message to start a conversation with the NEXORA team.</p>}
      </section>
      {projects.length ? <section className="card"><h2>Start a conversation</h2>
        {projects.map((project: any) => <form key={project.id} action="/api/portal/communication" method="post" style={{ display: 'grid', gap: 8, padding: '12px 0', borderBottom: '1px solid #292541' }}>
          <input type="hidden" name="action" value="message" />
          <input type="hidden" name="project_id" value={String(project.id)} />
          <strong>{String(project.name)}</strong>
          <textarea name="body" required maxLength={5000} rows={3} placeholder="Type your message..." style={{ width: '100%' }} />
          <button type="submit">Send message</button>
        </form>)}
      </section> : null}
    </>
  );

  const fileContent = <section className="card">
    <h2>Shared Documents</h2>
    {documents.length ? <ul>{documents.map((d: any) => <li key={d.id} style={{ padding: '10px 0', borderBottom: '1px solid #292541' }}>
      <strong>{String(d.name)}</strong> · {String(d.category ?? 'Document')} · <a href={`/api/portal/documents/${d.id}/download`}>Download</a>
    </li>)}</ul> : <p className="empty">No shared documents yet.</p>}
  </section>;

  const financeContent = <>{panel('Contracts', contracts, ['reference', 'title', 'amount', 'status', 'expires_on'])}{panel('Invoices & Payments', invoices, ['number', 'amount', 'paid', 'outstanding', 'due_on'])}</>;

  const requestsContent = (
    <>
      <section className="card" style={{ marginBottom: 18 }}>
        <h2>Request a Change</h2>
        {projects.length ? projects.map((project: any) => <form key={project.id} action="/api/portal/communication" method="post" style={{ display: 'grid', gap: 8, padding: '12px 0', borderBottom: '1px solid #292541' }}>
          <input type="hidden" name="action" value="change_request" />
          <input type="hidden" name="project_id" value={String(project.id)} />
          <strong>{String(project.name)}</strong>
          <input name="title" required maxLength={160} placeholder="Request title" />
          <textarea name="description" required maxLength={5000} rows={3} placeholder="Describe the change you need" />
          <select name="priority" defaultValue="normal"><option value="low">Low priority</option><option value="normal">Normal priority</option><option value="high">High priority</option></select>
          <button type="submit">Submit change request</button>
        </form>) : <p className="empty">No projects available.</p>}
      </section>
      <section className="card">
        <h2>Submitted Requests</h2>
        {changeRequests.length ? <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>{['Project', 'Request', 'Priority', 'Status', 'Submitted'].map(x => <th key={x} style={{ textAlign: 'left', padding: 10 }}>{x}</th>)}</tr></thead>
          <tbody>{changeRequests.map((r: any) => <tr key={r.id}>{[r.project_name, r.title, r.priority, r.status, new Date(r.created_at).toLocaleDateString()].map((v: any, i: number) => <td key={i} style={{ padding: 10, borderTop: '1px solid #292541' }}>{String(v)}</td>)}</tr>)}</tbody>
        </table></div> : <p className="empty">No change requests yet.</p>}
        {changeRequests.filter((r: any) => r.client_response).map((r: any) => <article key={`response-${r.id}`} style={{ padding: '10px 0', borderTop: '1px solid #292541' }}>
          <strong>NEXORA response · {String(r.title)}</strong><p style={{ whiteSpace: 'pre-wrap' }}>{String(r.client_response)}</p>
        </article>)}
      </section>
    </>
  );

  return <div className="shell portal-shell"><main style={{ marginLeft: 0, width: '100%' }}>
    <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div><h1>NEXORA <span>Client Portal</span></h1><p>Welcome, {user.name}. Here is your project workspace.</p></div>
      <form method="post" action="/api/portal/logout"><button>Sign out</button></form>
    </header>
    {params.sent ? <p className="card" role="status" style={{ marginBottom: 18 }}>Your message or request has been sent to the NEXORA team.</p> : null}
    <PortalTabs tabs={[
      { id: 'overview', label: 'Overview', content: overview },
      { id: 'projects', label: 'Projects', content: projectContent },
      { id: 'messages', label: 'Messages', content: messageContent },
      { id: 'files', label: 'Files', content: fileContent },
      { id: 'finance', label: 'Contracts & Payments', content: financeContent },
      { id: 'requests', label: 'Change Requests', content: requestsContent }
    ]} />
    <footer><span>NEXORA © {new Date().getFullYear()}</span><span>Client Portal</span></footer>
  </main></div>;
}
