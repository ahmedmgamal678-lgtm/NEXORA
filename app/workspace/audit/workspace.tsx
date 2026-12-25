'use client';
import { useEffect, useState } from 'react';

type Entry = { id: number; action: string; table_name: string; before: any; after: any; at: string; user_name: string | null; email: string | null };
type SecurityEvent = { id: number; event: string; ip_address: string | null; user_agent: string | null; created_at: string; user_name: string | null; email: string | null };

const cell: React.CSSProperties = { padding: 11, borderBottom: '1px solid #292541', textAlign: 'left', verticalAlign: 'top' };

export default function AuditWorkspace({ userName }: { userName: string }) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    Promise.all([
      fetch('/api/audit', { cache: 'no-store' }),
      fetch('/api/security-events', { cache: 'no-store' }),
    ]).then(async ([auditResponse, eventResponse]) => {
      const [auditData, eventData] = await Promise.all([auditResponse.json(), eventResponse.json()]);
      if (!auditResponse.ok || !eventResponse.ok) throw new Error(auditData.error || eventData.error || 'Unable to load audit history');
      setRows(auditData);
      setEvents(eventData);
    }).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, []);

  const needle = query.toLowerCase();
  const visible = rows.filter(x => [x.action, x.table_name, x.user_name, x.email].join(' ').toLowerCase().includes(needle));
  const visibleEvents = events.filter(x => [x.event, x.ip_address, x.user_name, x.email, x.user_agent].join(' ').toLowerCase().includes(needle));

  return <div className="shell">
    <aside>
      <div className="brand"><b>N</b><strong>NEXORA</strong><small>Beyond Ideas. Building the Future.</small></div>
      <nav>{[['/','⌂','Dashboard'],['/workspace/settings','⚙','Settings'],['/workspace/audit','◷','Audit Log']].map(([href, icon, title]) =>
        <a key={href} href={href} aria-current={href === '/workspace/audit' ? 'page' : undefined}><i>{icon}</i>{title}</a>)}</nav>
      <div className="me"><strong>{userName}</strong><form method="post" action="/api/auth/logout"><button>Sign out</button></form></div>
    </aside>
    <main>
      <header><h1>Security & Audit History</h1><p>Database changes and staff authentication events. Latest 250 entries in each list.</p></header>
      <section className="card">
        <input placeholder="Search records, users, IP or browser…" value={query} onChange={e => setQuery(e.target.value)}
          style={{ background: '#0a0918', border: '1px solid #3b3660', borderRadius: 8, padding: 11, color: 'inherit', width: '100%', maxWidth: 420, marginBottom: 16 }} />
        {error && <p role="alert" style={{ color: '#fca5a5' }}>{error}</p>}
        {loading ? <p className="empty">Loading security history…</p> : <>
          <h2>Sign-in & account security</h2>
          {visibleEvents.length === 0 ? <p className="empty">No security events found.</p> : <div style={{ overflowX: 'auto', marginBottom: 28 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 850 }}>
              <thead><tr>{['Date','User','Event','IP address','Browser / device'].map(x => <th key={x} style={{ ...cell, color: '#a19dc0' }}>{x}</th>)}</tr></thead>
              <tbody>{visibleEvents.map(event => <tr key={event.id}>
                <td style={cell}>{new Date(event.created_at).toLocaleString()}</td>
                <td style={cell}>{event.user_name || event.email || 'Deleted account'}</td>
                <td style={cell}>{event.event.replaceAll('_', ' ')}</td>
                <td style={cell}>{event.ip_address || 'Not provided'}</td>
                <td style={{ ...cell, maxWidth: 280, overflowWrap: 'anywhere' }}>{event.user_agent || 'Not provided'}</td>
              </tr>)}</tbody>
            </table>
          </div>}
          <h2>Database changes</h2>
          {visible.length === 0 ? <p className="empty">No database audit entries found.</p> : <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
              <thead><tr>{['Date','User','Action','Record type','Record ID'].map(x => <th key={x} style={{ ...cell, color: '#a19dc0' }}>{x}</th>)}</tr></thead>
              <tbody>{visible.map(entry => <tr key={entry.id}>
                <td style={cell}>{new Date(entry.at).toLocaleString()}</td>
                <td style={cell}>{entry.user_name || entry.email || 'System'}</td>
                <td style={cell}>{entry.action}</td>
                <td style={cell}>{entry.table_name}</td>
                <td style={cell}>{entry.after?.id ?? entry.before?.id ?? '—'}</td>
              </tr>)}</tbody>
            </table>
          </div>}
        </>}
      </section>
      <footer><span>NEXORA © {new Date().getFullYear()}</span><span>Administration · Security</span></footer>
    </main>
  </div>;
}
