// Needs the app on :3000 and an EMPTY test database. Creates test records.
import pg from 'pg'; import assert from 'node:assert/strict'; import { randomBytes, scryptSync } from 'node:crypto';
const B = 'http://localhost:3000', db = new pg.Client({ connectionString: process.env.DATABASE_URL }); await db.connect();
let n = 0; const ok = (name, a, b) => { assert.equal(a, b, name); n++; console.log('PASS', name); };
const cookie = r => r.headers.get('set-cookie')?.split(';')[0];
const auth = async (a, o) => cookie(await fetch(`${B}/api/auth/${a}`, { method: 'POST', body: new URLSearchParams(o), redirect: 'manual' }));
const api = async (c, method, path, body) => { const r = await fetch(`${B}/api/data/${path}`, { method, headers: { cookie: c ?? '', 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return { s: r.status, d: await r.json().catch(() => null) }; };
const pw = 'longpassword1';
const admin = await auth('setup', { name: 'A', email: 'a@t.io', password: pw });
const make = async (path, body) => { const r = await api(admin, 'POST', path, body); assert.equal(r.s, 201, path + JSON.stringify(r.d)); return r.d.id; };
ok('guest refused', (await api(null, 'GET', 'clients')).s, 401);
await make('users', { name: 'M', email: 'm@t.io', password: pw, role: 'manager' });
const memberId = await make('users', { name: 'W', email: 'w@t.io', password: pw, role: 'member' });
const mgr = await auth('login', { email: 'm@t.io', password: pw }), mem = await auth('login', { email: 'w@t.io', password: pw });
const client = await make('clients', { name: 'Test client' });
for (const t of ['leads', 'proposals', 'projects', 'tasks', 'documents']) ok(`list ${t}`, (await api(mgr, 'GET', t)).s, 200);
ok('document metadata cannot bypass secure upload', (await api(mgr, 'POST', 'documents', { name: 'Forged', storage_key: 'documents/other.pdf' })).s, 405);
ok('create lead', (await api(mgr, 'POST', 'leads', { name: 'L' })).s, 201);
ok('update client', (await api(mgr, 'PATCH', `clients/${client}`, { status: 'active' })).s, 200);
ok('unknown field refused', (await api(mgr, 'POST', 'clients', { name: 'x', id: 9 })).s, 400);
ok('bad date refused', (await api(mgr, 'POST', 'projects', { client_id: client, name: 'p', deadline: '2026-02-31' })).s, 400);
ok('manager blocked from finance', (await api(mgr, 'GET', 'invoices')).s, 403);
ok('manager blocked from users', (await api(mgr, 'GET', 'users')).s, 403);
ok('member blocked from clients', (await api(mem, 'GET', 'clients')).s, 403);
const prop = await make('proposals', { client_id: client, title: 'Q', total: '1000' });
ok('unapproved proposal refused', (await api(mgr, 'POST', 'projects', { client_id: client, proposal_id: prop, name: 'P' })).s, 409);
await api(mgr, 'PATCH', `proposals/${prop}`, { status: 'approved' });
const project = await make('projects', { client_id: client, proposal_id: prop, name: 'P' });
const task = await make('tasks', { project_id: project, title: 'T', assignee_id: memberId });
const other = await make('tasks', { project_id: project, title: 'O' });
ok('member ticks own task', (await api(mem, 'PATCH', `tasks/${task}`, { done: true })).s, 200);
ok('member cannot tick others', (await api(mem, 'PATCH', `tasks/${other}`, { done: true })).s, 404);
ok('member cannot retitle', (await api(mem, 'PATCH', `tasks/${task}`, { title: 'z' })).s, 403);
ok('delivery needs review', (await api(mgr, 'PATCH', `projects/${project}`, { status: 'delivered' })).s, 409);
await make('quality_reviews', { project_id: project, decision: 'approved' });
ok('delivery after approval', (await api(mgr, 'PATCH', `projects/${project}`, { status: 'delivered' })).s, 200);
const money = async () => (await db.query('select * from project_finance where project_id=$1', [project])).rows[0];
ok('quotation is not revenue', Number((await money()).received), 0);
const inv = await make('invoices', { number: 'INV-1', client_id: client, project_id: project, amount: '1000', status: 'issued' });
ok('invoice is not revenue', Number((await money()).received), 0);
const pay = await make('payments', { invoice_id: inv, amount: '600.50', received_on: '2026-12-01' });
ok('overpayment refused', (await api(admin, 'POST', 'payments', { invoice_id: inv, amount: '400', received_on: '2026-12-02' })).s, 409);
await make('expenses', { project_id: project, category: 'design', amount: '100', status: 'paid', paid_on: '2026-12-03' });
ok('profit = received - paid expenses', (await money()).profit, '500.50');
ok('issued amount locked', (await api(admin, 'PATCH', `invoices/${inv}`, { amount: '1' })).s, 409);
ok('paid invoice cannot be voided', (await api(admin, 'DELETE', `invoices/${inv}`)).s, 409);
ok('void payment', (await api(admin, 'DELETE', `payments/${pay}`)).s, 200);
ok('voided money leaves revenue', Number((await money()).received), 0);
ok('archive client', (await api(mgr, 'DELETE', `clients/${client}`)).s, 200);
ok('archived record kept', (await db.query('select 1 from clients where archived_at is not null')).rowCount, 1);
await assert.rejects(db.query('delete from clients')); ok('hard delete blocked', 1, 1);
await assert.rejects(db.query('delete from audit_logs')); ok('audit log protected', 1, 1);
ok('audit records who, without passwords', (await db.query("select count(*)::int n from audit_logs where user_id is not null and table_name='users' and after ? 'password_hash'")).rows[0].n, 0);
await api(admin, 'PATCH', `users/${memberId}`, { active: false });
ok('deactivated user signed out', (await api(mem, 'GET', 'tasks')).s, 401);

const client2 = await make('clients', { name: 'Other client' });
const project2 = await make('projects', { client_id: client2, name: 'Private project B' });
const portalPassword = 'portal-test-password-12';
const salt = randomBytes(16).toString('hex');
const portalHash = salt + ':' + scryptSync(portalPassword, salt, 64).toString('hex');
const portalEmail = 'portal@t.io';
const portalUser = (await db.query(
  'insert into client_portal_users(client_id,name,email,password_hash) values($1,$2,$3,$4) returning id',
  [client, 'Portal Test', portalEmail, portalHash]
)).rows[0].id;
const portalForm = new URLSearchParams({ email: portalEmail, password: portalPassword });
const portalLogin = await fetch(`${B}/api/portal/login`, { method: 'POST', body: portalForm, redirect: 'manual' });
const portalCookie = cookie(portalLogin);
ok('portal login succeeds', portalLogin.status, 303);
assert.ok(portalCookie, 'portal session cookie is set'); n++;
const portalMessage = new URLSearchParams({ action: 'message', project_id: String(project), body: 'Portal message' });
const sentMessage = await fetch(`${B}/api/portal/communication`, { method: 'POST', headers: { cookie: portalCookie }, body: portalMessage, redirect: 'manual' });
ok('portal client can message own project', sentMessage.status, 303);
const crossMessage = new URLSearchParams({ action: 'message', project_id: String(project2), body: 'Should not cross tenants' });
const deniedMessage = await fetch(`${B}/api/portal/communication`, { method: 'POST', headers: { cookie: portalCookie }, body: crossMessage, redirect: 'manual' });
ok('portal client cannot message another client project', deniedMessage.status, 404);
const portalPage = await fetch(`${B}/portal`, { headers: { cookie: portalCookie } });
const portalHtml = await portalPage.text();
ok('portal page loads', portalPage.status, 200);
ok('portal displays own project', portalHtml.includes('<h3>P</h3>'), true);
ok('portal hides other client project', portalHtml.includes('Private project B'), false);
const privateDoc = (await db.query(
  "insert into documents(client_id,project_id,name,category,storage_key,uploaded_by,file_name,mime_type,size_bytes,sha256,shared_with_client) values($1,$2,'Private','test','documents/private-test.pdf',$3,'private.pdf','application/pdf',10,$4,true) returning id",
  [client2, project2, 1, '0'.repeat(64)]
)).rows[0].id;
ok('document storage key cannot be changed through generic API', (await api(mgr, 'PATCH', `documents/${privateDoc}`, { storage_key: 'documents/other.pdf' })).s, 405);
ok('document sharing cannot bypass dedicated permission route', (await api(mgr, 'PATCH', `documents/${privateDoc}`, { shared_with_client: false })).s, 405);
ok('document ownership cannot be reassigned through generic API', (await api(mgr, 'PATCH', `documents/${privateDoc}`, { client_id: client })).s, 405);
const privateDownload = await fetch(`${B}/api/portal/documents/${privateDoc}/download`, { headers: { cookie: portalCookie } });
ok('portal cannot download another client document', privateDownload.status, 404);

console.log(n, 'checks passed'); await db.end();
