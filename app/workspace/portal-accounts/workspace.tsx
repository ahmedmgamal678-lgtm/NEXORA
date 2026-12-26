'use client';
import { useEffect, useState } from 'react';

type Client = { id: number; name: string };
type Account = { id: number; client_id: number; client_name: string; name: string; email: string; active: boolean };
const field: React.CSSProperties = { background: '#0a0918', border: '1px solid #3b3660', borderRadius: 8, padding: 10, color: 'inherit', width: '100%' };

export default function PortalAccounts() {
  const [clients, setClients] = useState<Client[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [form, setForm] = useState({ client_id: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [inviting, setInviting] = useState<number | null>(null);

  async function load() {
    const [clientResponse, accountResponse] = await Promise.all([
      fetch('/api/data/clients', { cache: 'no-store' }),
      fetch('/api/portal/accounts', { cache: 'no-store' }),
    ]);
    const clientData = await clientResponse.json();
    const accountData = await accountResponse.json();
    if (!clientResponse.ok || !accountResponse.ok) throw new Error(clientData.error || accountData.error || 'Unable to load portal accounts');
    setClients(clientData);
    setAccounts(accountData);
  }

  useEffect(() => { load().catch((e) => setError(e.message)); }, []);

  async function create(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/portal/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, client_id: Number(form.client_id) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create account');
      setForm({ client_id: '', name: '', email: '', password: '' });
      setNotice('Portal account created with its password. Share the login details securely with the client.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to create account');
    } finally {
      setBusy(false);
    }
  }

  async function invite(id: number) {
    setInviting(id);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/portal/accounts/' + id + '/invite', { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to send invitation');
      setNotice('Invitation email sent successfully.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send invitation');
    } finally {
      setInviting(null);
    }
  }

  return <div className="shell">
    <aside>
      <div className="brand"><b>N</b><strong>NEXORA</strong><small>Beyond Ideas. Building the Future.</small></div>
      <nav><a href="/">⌂ Dashboard</a><a href="/clients">♧ Clients</a><a href="/workspace/projects">▣ Projects</a><a href="/workspace/portal-accounts" aria-current="page">♙ Client Portal Accounts</a></nav>
    </aside>
    <main>
      <header><h1>Client Portal Accounts</h1><p>Create and manage secure customer access.</p></header>
      <section className="card" style={{ maxWidth: 650, marginBottom: 18 }}>
        <h2>Create portal account</h2>
        <form onSubmit={create} style={{ display: 'grid', gap: 12 }}>
          <label>Client<select required value={form.client_id} onChange={e => setForm({ ...form, client_id: e.target.value })} style={field}>
            <option value="">Select client</option>{clients.map(c => <option key={c.id} value={c.id}>{c.name} (#{c.id})</option>)}
          </select></label>
          <label>Contact name<input required maxLength={160} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} style={field} /></label>
          <label>Email<input required type="email" maxLength={254} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} style={field} /></label>
          <label>Password<input required type="password" minLength={12} maxLength={1024} autoComplete="new-password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} style={field} /></label>
          <p className="empty">Use at least 12 characters. The password is stored as a secure hash and is never shown in the accounts list.</p>
          {error && <p role="alert" style={{ color: '#fca5a5' }}>{error}</p>}
          <button disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        </form>
      </section>
      <section className="card">
        <h2>Existing accounts</h2>
        {notice && <p role="status" style={{ color: '#86efac' }}>{notice}</p>}
        {error && <p role="alert" style={{ color: '#fca5a5' }}>{error}</p>}
        {accounts.length ? <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['Client', 'Contact', 'Email', 'Status', 'Invitation'].map(x => <th key={x} style={{ textAlign: 'left', padding: 10 }}>{x}</th>)}</tr></thead>
            <tbody>{accounts.map(account => <tr key={account.id}>
              <td style={{ padding: 10 }}>{account.client_name}</td>
              <td style={{ padding: 10 }}>{account.name}</td>
              <td style={{ padding: 10 }}>{account.email}</td>
              <td style={{ padding: 10 }}>{account.active ? 'Active' : 'Disabled'}</td>
              <td style={{ padding: 10 }}><button type="button" disabled={inviting === account.id || !account.active} onClick={() => invite(account.id)}>{inviting === account.id ? 'Sending…' : 'Send invitation'}</button></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="empty">No portal accounts yet.</p>}
      </section>
      <footer><span>NEXORA © {new Date().getFullYear()}</span><span>Administration</span></footer>
    </main>
  </div>;
}
