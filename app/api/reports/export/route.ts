import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
export const dynamic = 'force-dynamic';

const datasets: Record<string, { filename: string; columns: string[]; admin?: boolean; managers?: boolean; sql: string }> = {
  clients: { filename: 'nexora-clients.csv', columns: ['id','name','business_type','email','phone','status','created_at'], managers: true, sql: "select id,name,business_type,email,phone,status,created_at from clients where archived_at is null order by id" },
  leads: { filename: 'nexora-leads.csv', columns: ['id','name','email','phone','stage','owner_id','client_id','created_at'], managers: true, sql: "select id,name,email,phone,stage,owner_id,client_id,created_at from leads where archived_at is null order by id" },
  projects: { filename: 'nexora-projects.csv', columns: ['id','name','client_id','category','status','progress','budget','deadline','created_at'], managers: true, sql: "select id,name,client_id,category,status,progress,budget,deadline,created_at from projects where archived_at is null order by id" },
  tasks: { filename: 'nexora-tasks.csv', columns: ['id','project_id','title','assignee_id','due_date','done','created_at'], sql: "select id,project_id,title,assignee_id,due_date,done,created_at from tasks where archived_at is null order by id" },
  finance: { filename: 'nexora-finance.csv', columns: ['invoice_number','client_name','amount','paid','outstanding','status','due_on'], admin: true, sql: "select i.number invoice_number,c.name client_name,i.amount,coalesce(b.paid,0) paid,coalesce(b.outstanding,0) outstanding,i.status,i.due_on from invoices i join clients c on c.id=i.client_id left join invoice_balances b on b.id=i.id where i.status <> 'void' order by i.id" },
};
const cell = (value: unknown) => {
  let s = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+@\-\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
};
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const gate = await rateLimit(`report-export:${user.id}`, 12, 60);
  if (!gate.allowed) return NextResponse.json({ error: 'Export limit reached. Try again shortly.' }, { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } });
  const type = req.nextUrl.searchParams.get('type') || '';
  const dataset = datasets[type];
  if (!dataset) return NextResponse.json({ error: 'Unknown report export' }, { status: 400 });
  if (dataset.admin && user.role !== 'admin') return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  if (dataset.managers && !['admin','manager'].includes(user.role)) return NextResponse.json({ error: 'Manager access required' }, { status: 403 });
  const sql = type === 'tasks' && user.role === 'member' ? dataset.sql.replace('where archived_at is null', 'where archived_at is null and assignee_id=$1') : dataset.sql;
  const rows = await q(sql, type === 'tasks' && user.role === 'member' ? [user.id] : []);
  const headers = dataset.columns;
  const csv = [headers.map(cell).join(','), ...rows.map((row: Record<string, unknown>) => headers.map(h => cell(row[h])).join(','))].join('\r\n');
  return new NextResponse('\uFEFF' + csv, { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${dataset.filename}"`, 'Cache-Control': 'no-store' } });
}
