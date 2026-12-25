import { NextRequest,NextResponse } from 'next/server';
import { currentUser,hash,verify } from '@/lib/auth';
import { q } from '@/lib/db';
import { logSecurityEvent } from '@/lib/security-events';
import { rateLimit } from '@/lib/rate-limit';
export async function POST(req:NextRequest){
 const origin=req.headers.get('origin'); if(origin && new URL(origin).host!==req.headers.get('host')) return NextResponse.json({error:'Cross-site request'},{status:403});
 const user=await currentUser(); if(!user) return NextResponse.json({error:'Sign in first'},{status:401});
 const gate=await rateLimit(`password-change:${user.id}`,5,15*60);
 if(!gate.allowed) return NextResponse.json({error:'Too many attempts. Please wait and try again.'},{status:429,headers:{'Retry-After':String(gate.retryAfter)}});
 const body=await req.json().catch(()=>null); if(!body || typeof body.currentPassword!=='string' || typeof body.newPassword!=='string' || body.newPassword.length<12 || body.newPassword.length>200) return NextResponse.json({error:'New password must be 12–200 characters'},{status:400});
 const [record]=await q('select password_hash from users where id=$1 and active=true',[user.id]);
 if(!record || !verify(body.currentPassword,record.password_hash)) return NextResponse.json({error:'Current password is incorrect'},{status:400});
 await q('update users set password_hash=$1 where id=$2',[hash(body.newPassword),user.id]);
 await logSecurityEvent(req,user.id,'password_changed');
 await q('delete from sessions where user_id=$1',[user.id]);
 return NextResponse.json({ok:true,signInAgain:true});
}
