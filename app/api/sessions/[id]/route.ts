import { NextRequest, NextResponse } from 'next/server';
import { currentUser, sessionTokenHash } from '@/lib/auth';
import { q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
export async function DELETE(req: NextRequest, {params}:{params:Promise<{id:string}>}) {
  const origin=req.headers.get('origin');
  if(origin && new URL(origin).host!==req.headers.get('host')) return NextResponse.json({error:'Cross-site request'},{status:403});
  const user=await currentUser();
  if(!user) return NextResponse.json({error:'Sign in first'},{status:401});
  const gate=await rateLimit(`sessions:revoke-one:${user.id}`,20,60*60);
  if(!gate.allowed) return NextResponse.json({error:'Too many requests. Try again later.'},{status:429,headers:{'Retry-After':String(gate.retryAfter)}});
  const {id}=await params;
  if(!/^\d+$/.test(id)) return NextResponse.json({error:'Invalid session'}, {status:400});
  const token=req.cookies.get('session')?.value??'';
  const result=await q('delete from sessions where id=$1 and user_id=$2 and token_hash<>$3 returning id',[Number(id),user.id,sessionTokenHash(token)]);
  if(!result.length) return NextResponse.json({error:'Session not found or it is the current session'},{status:404});
  return NextResponse.json({ok:true});
}
