import { pool } from './db';
import { hash, type User } from './auth';
type Spec = { fields: Record<string, string>; required: string[]; roles: string; remove?: 'archive' | 'void' | 'voidStatus'; stamp?: string; readonly?: boolean };
const AM = 'admin,manager';
const e = (table: string, req: string, fields: Record<string, string>, extra: Partial<Spec> = {}): [string, Spec] => [table, { fields, required: req.split(','), roles: AM, remove: 'archive', ...extra }];
export const ENTITIES: Record<string, Spec> = Object.fromEntries([
  e('users', 'name,email,password,role', { name: 'text', email: 'email', password: 'password', role: 'admin|manager|member', job_title: 'text', is_contractor: 'bool', active: 'bool' }, { roles: 'admin', remove: undefined }),
  e('leads', 'name', { name: 'text', email: 'email', phone: 'text', stage: 'new|assessment|proposal|approved|lost', owner_id: 'id', client_id: 'id' }),
  e('clients', 'name', { name: 'text', business_type: 'text', email: 'email', phone: 'text', status: 'lead|active|inactive', portal_password: 'password' }),
  e('client_notes', 'client_id,body', { client_id: 'id', body: 'text' }, { stamp: 'author_id' }),
  e('proposals', 'client_id,title,total', { client_id: 'id', lead_id: 'id', title: 'text', total: 'money', status: 'draft|sent|approved|rejected' }),
  e('contracts', 'reference,client_id,title,amount', { reference: 'text', client_id: 'id', project_id: 'id', title: 'text', amount: 'money', status: 'draft|sent|accepted|rejected|expired', sent_on: 'date', expires_on: 'date', notes: 'text' }, { stamp: 'created_by' }),
  e('projects', 'client_id,name', { client_id: 'id', proposal_id: 'id', manager_id: 'id', current_stage_id: 'id', name: 'text', category: 'text', status: 'planning|in_progress|review|pending|delivered|cancelled', progress: 'percent', budget: 'nonnegativeMoney', deadline: 'date' }),
  e('project_stages', 'project_id,name,position', { project_id: 'id', name: 'text', position: 'nonnegativeInt', color: 'hexColor', is_terminal: 'bool' }),
  e('tasks', 'project_id,title', { project_id: 'id', stage_id: 'id', parent_id: 'id', assignee_id: 'id', title: 'text', due_date: 'date', done: 'bool' }),
  e('documents', 'name,storage_key', { client_id: 'id', project_id: 'id', name: 'text', category: 'text' }, { stamp: 'uploaded_by', readonly: true }),
  e('quality_reviews', 'project_id,decision', { project_id: 'id', decision: 'approved|rejected', comment: 'text' }, { stamp: 'reviewer_id', remove: undefined, readonly: true }),
  e('invoices', 'number,client_id,amount', { number: 'text', client_id: 'id', project_id: 'id', amount: 'money', status: 'draft|issued', due_on: 'date' }, { roles: 'admin', remove: 'voidStatus' }),
  e('payments', 'invoice_id,amount,received_on', { invoice_id: 'id', amount: 'money', received_on: 'date' }, { roles: 'admin', remove: 'void' }),
  e('expenses', 'category,amount', { project_id: 'id', payee_id: 'id', category: 'text', amount: 'money', status: 'pending|paid', paid_on: 'date' }, { roles: 'admin', remove: 'void' }),
]);
export class Fail extends Error { constructor(public code: number, message: string) { super(message); } }
function valid(type: string, v: unknown) {
  if (type === 'money' || type === 'nonnegativeMoney') {
    const s = typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' ? v : '';
    const min = type === 'money' ? 0.000001 : 0;
    return /^\d{1,12}(\.\d{1,2})?$/.test(s) && Number(s) >= min;
  }
  if (type === 'bool') return typeof v === 'boolean';
  if (type === 'id') return Number.isInteger(v) && (v as number) > 0 && (v as number) < 2 ** 31;
  if (type === 'percent' || type === 'nonnegativeInt') return Number.isInteger(v) && (v as number) >= 0 && (type !== 'percent' || (v as number) <= 100);
  if (type === 'hexColor') return typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v);
  if (typeof v !== 'string' || !v.trim() || v.length > 5000) return false;
  if (type === 'date') return /^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
  if (type === 'email') return /^\S+@\S+\.\S+$/.test(v);
  if (type === 'password') return v.length >= 10;
  return type === 'text' || type.split('|').includes(v);
}
// Every identifier in the SQL comes from ENTITIES; values are always parameters.
export async function run(user: User, name: string, op: 'list' | 'create' | 'update' | 'remove', id?: number, body: Record<string, unknown> = {}) {
  const spec = Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : undefined;
  if (!spec) throw new Fail(404, 'Unknown resource');
  if (name === 'documents' && op === 'create') throw new Fail(405, 'Upload documents through the secure upload endpoint');
  const member = user.role === 'member';
  const ownTask = member && name === 'tasks' && (op === 'list' || (op === 'update' && Object.keys(body).join() === 'done'));
  if (!spec.roles.split(',').includes(user.role) && !ownTask) throw new Fail(403, 'Not allowed');
  if (id !== undefined && !valid('id', id)) throw new Fail(400, 'Bad id');
  const cols = name === 'users' ? 'id,name,email,role,job_title,is_contractor,active' : '*';
  if (op === 'list') {
    const filters: string[] = [];
    const args: unknown[] = [];
    if (ownTask) { args.push(user.id); filters.push(`assignee_id=$${args.length}`); }
    if (Object.hasOwn(spec.fields, 'active')) filters.push('active=true');
    if (Object.hasOwn(spec.fields, 'archived_at') || ['clients','leads','client_notes','proposals','contracts','projects','tasks','documents','project_stages'].includes(name)) filters.push('archived_at is null');
    if (name === 'payments' || name === 'expenses') filters.push('voided_at is null');
    if (name === 'invoices') filters.push(`status <> 'void'`);
    const where = filters.length ? `where ${filters.join(' and ')}` : '';
    return (await pool.query(`select ${cols} from ${name} ${where} order by id desc limit 200`, args)).rows;
  }
  if ((op === 'update' && spec.readonly) || (op === 'remove' && !spec.remove)) throw new Fail(405, 'Not supported');
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body)) {
    if (!Object.hasOwn(spec.fields, k) || !(valid(spec.fields[k], v) || (v === null && !spec.required.includes(k)))) throw new Fail(400, `Invalid field: ${k}`);
    data[k === 'password' ? 'password_hash' : k] = k === 'password' ? hash(v as string) : k === 'email' && v ? (v as string).toLowerCase() : v;
  }
  if (op === 'create') {
    const missing = spec.required.find(k => body[k] === undefined || body[k] === null || body[k] === '');
    if (missing) throw new Fail(400, `Missing field: ${missing}`);
    // Leave omitted optional values out of INSERT so PostgreSQL defaults apply.
    for (const key of Object.keys(data)) {
      if (data[key] === null && !spec.required.includes(key)) delete data[key];
    }
    if (spec.stamp) data[spec.stamp] = user.id;
  }
  const portalPasswordHash = typeof data.portal_password === 'string' ? (data.portal_password.length >= 12 && data.portal_password.length <= 1024 ? hash(data.portal_password) : (() => { throw new Fail(400, 'Client portal password must be at least 12 characters'); })()) : undefined;
  delete data.portal_password;
  if (portalPasswordHash && (name !== 'clients' || body.status !== 'active' || typeof body.email !== 'string' || !body.email.trim())) throw new Fail(400, 'A portal password can only be set for an active client with an email address');
  if (op === 'update' && !Object.keys(data).length && !portalPasswordHash) throw new Fail(400, 'Nothing to update');
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('app.user_id',$1,true)", [String(user.id)]);
    const keys = Object.keys(data), vals = Object.values(data);
    let sql: string, args = vals;
    if (op === 'create') sql = `insert into ${name}(${keys}) values(${keys.map((_, i) => '$' + (i + 1))}) returning id`;
    else if (op === 'update' && keys.length === 0 && name === 'clients' && portalPasswordHash) {
      args = [id];
      sql = 'select id from clients where id=$1 and archived_at is null';
    } else {
      const set = op === 'update' ? keys.map((k, i) => `${k}=$${i + 1}`).join() : spec.remove === 'archive' ? 'archived_at=now()' : spec.remove === 'void' ? 'voided_at=now()' : "status='void'";
      args = op === 'update' ? [...vals] : [];
      args.push(id);
      let where = `id=$${args.length}`;
      if (spec.remove === 'archive') where += ' and archived_at is null';
      if (ownTask) { args.push(user.id); where += ` and assignee_id=$${args.length}`; }
      sql = `update ${name} set ${set} where ${where} returning id`;
    }
    const row = (await c.query(sql, args)).rows[0];
    if (!row) throw new Fail(404, 'Record not found');
    if (name === 'users' && (data.active === false || data.password_hash || data.role)) await c.query('delete from sessions where user_id=$1', [row.id]);
    if (op === 'create' && (name === 'clients' || name === 'projects')) await c.query('insert into activity(message) values($1)', [`New ${name.slice(0, -1)}: ${data.name}`]);
    // Provision or synchronize Client Portal access whenever a client becomes active.
    // Portal credentials are stored only on the portal-user record.
    if (name === 'clients' && (op === 'create' || op === 'update')) {
      const clientId = op === 'create' ? Number(row.id) : Number(id);
      const client = (await c.query('select id,name,email,status from clients where id=$1 for update', [clientId])).rows[0];
      if (client?.status === 'active' && client.email) {
        const portal = (await c.query('select id from client_portal_users where client_id=$1 order by id limit 1 for update', [clientId])).rows[0];
        if (portal) {
          const conflict = (await c.query('select id from client_portal_users where lower(email)=lower($1) and client_id<>$2 limit 1', [client.email, clientId])).rows[0];
          if (conflict) throw new Fail(409, 'This email is already assigned to another client portal account');
          await c.query(`update client_portal_users set name=$1,email=$2,active=true${portalPasswordHash ? ',password_hash=$4' : ''} where id=$3`, portalPasswordHash ? [client.name, client.email.toLowerCase(), portal.id, portalPasswordHash] : [client.name, client.email.toLowerCase(), portal.id]);
          await c.query('update client_portal_users set active=false where client_id=$1 and id<>$2', [clientId, portal.id]);
        } else {
          if (!portalPasswordHash) throw new Fail(400, 'Set a client portal password (at least 12 characters) for this active client');
          const created = await c.query(`insert into client_portal_users(client_id,name,email,password_hash,active)
            values($1,$2,$3,$4,true)
            on conflict(email) do update set name=excluded.name,active=true,password_hash=excluded.password_hash
            where client_portal_users.client_id=excluded.client_id
            returning id`, [clientId, client.name, client.email.toLowerCase(), portalPasswordHash]);
          if (!created.rows[0]) throw new Fail(409, 'This email is already assigned to another client portal account');
        }
      } else {
        await c.query('update client_portal_users set active=false where client_id=$1', [clientId]);
      }
    }
    await c.query('commit');
    return row;
  } catch (err) {
    await c.query('rollback');
    if (err instanceof Fail) throw err;
    const pg = err as { code?: string; message: string };
    if (pg.code === 'P0001') throw new Fail(409, pg.message);
    if (pg.code?.startsWith('23')) throw new Fail(409, 'Conflicts with existing data');
    throw err;
  } finally { c.release(); }
}
