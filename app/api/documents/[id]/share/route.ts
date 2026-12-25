import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
export async function PATCH(req: NextRequest, ctx: { params: Promise<{id:string}> }) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({error:'Forbidden'},{status:403});
  const user = await currentUser();
  if (!user) return NextResponse.json({error:'Sign in first'},{status:401});
  if (!['admin','manager'].includes(user.role)) return NextResponse.json({error:'Manager access required'},{status:403});
  const id = Number((await ctx.params).id);
  const body = await req.json().catch(()=>null);
  if (!Number.isSafeInteger(id) || id < 1 || typeof body?.shared_with_client !== 'boolean') return NextResponse.json({error:'Invalid sharing update'},{status:400});
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('app.user_id',$1,true)",[String(user.id)]);
    const result = await c.query('update documents set shared_with_client=$1 where id=$2 and archived_at is null returning id,shared_with_client',[body.shared_with_client,id]);
    if (!result.rowCount) { await c.query('rollback'); return NextResponse.json({error:'Document not found'},{status:404}); }
    await c.query('commit');
    return NextResponse.json(result.rows[0]);
  } catch { await c.query('rollback'); return NextResponse.json({error:'Unable to update document sharing'},{status:500}); }
  finally { c.release(); }
}
