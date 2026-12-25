import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
export async function PATCH(req: NextRequest, ctx: { params: Promise<{id:string}> }) {
  const origin=req.headers.get('origin'); if(origin && new URL(origin).host!==req.headers.get('host')) return NextResponse.json({error:'Forbidden'},{status:403});
  const user=await currentUser(); if(!user) return NextResponse.json({error:'Sign in first'},{status:401});
  if(!['admin','manager'].includes(user.role)) return NextResponse.json({error:'Manager access required'},{status:403});
  const id=Number((await ctx.params).id), body=await req.json().catch(()=>null);
  const status=String(body?.status??''), note=String(body?.staff_note??'').trim(), response=String(body?.client_response??'').trim();
  if(!Number.isSafeInteger(id)||id<1||!['submitted','reviewing','approved','declined','in_progress','completed'].includes(status)||note.length>5000||response.length>5000) return NextResponse.json({error:'Invalid request update'},{status:400});
  const c=await pool.connect();
  try { await c.query('begin'); await c.query("select set_config('app.user_id',$1,true)",[String(user.id)]);
    const result=await c.query(`update change_requests set status=$1,staff_note=$2,client_response=$3,reviewed_by=$4,reviewed_at=now(),updated_at=now() where id=$5 returning id`,[status,note||null,response||null,user.id,id]);
    if(!result.rowCount){await c.query('rollback');return NextResponse.json({error:'Request not found'},{status:404});}
    await c.query('commit'); return NextResponse.json({ok:true});
  } catch {await c.query('rollback');return NextResponse.json({error:'Unable to update request'},{status:500});} finally {c.release();}
}
