import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { pool, q } from '@/lib/db';
import { hash } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';
import { logSecurityEvent } from '@/lib/security-events';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
function sameOrigin(req:NextRequest){const origin=req.headers.get('origin');return !origin||new URL(origin).host===req.headers.get('host');}
export async function POST(req:NextRequest){
 if(!sameOrigin(req)) return NextResponse.json({error:'Cross-site request'},{status:403});
 const body=await req.json().catch(()=>null);
 if(!body||typeof body.action!=='string') return NextResponse.json({error:'Invalid request'},{status:400});
 const ip=(req.headers.get('x-forwarded-for')||'unknown').split(',')[0].trim().slice(0,64);
 if(body.action==='request'){
  const email=typeof body.email==='string'?body.email.trim().toLowerCase().slice(0,254):'';
  if(!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({error:'Enter a valid email address'},{status:400});
  const [byEmail,byIp]=await Promise.all([rateLimit('staff-reset:email:'+email,3,3600),rateLimit('staff-reset:ip:'+ip,8,3600)]);
  if(!byEmail.allowed||!byIp.allowed) return NextResponse.json({error:'Too many requests. Try again later.'},{status:429});
  const [user]=await q('select id,email from users where email=$1 and active=true',[email]);
  const apiKey=process.env.RESEND_API_KEY,from=process.env.NOTIFICATION_FROM_EMAIL;
  if(user&&apiKey&&from){
   await q('update staff_password_resets set used_at=now() where user_id=$1 and used_at is null',[user.id]);
   const token=randomBytes(32).toString('hex'), tokenHash=digest(token);
   await q("insert into staff_password_resets(token_hash,user_id,expires_at) values($1,$2,now()+interval '30 minutes')",[tokenHash,user.id]);
   const link=new URL('/forgot-password',req.nextUrl.origin);link.searchParams.set('token',token);
   try{
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify({from,to:[user.email],subject:'Reset your NEXORA staff password',text:'A password reset was requested for your NEXORA staff account. This one-time link expires in 30 minutes:\n\n'+link.toString()+'\n\nIf you did not request this, ignore this email.'}),signal:AbortSignal.timeout(10000)});
    if(!response.ok) throw new Error('Resend returned '+response.status);
   }catch(error){await q('delete from staff_password_resets where token_hash=$1 and used_at is null',[tokenHash]);console.error('Staff password reset email failed',error);}
  }
  return NextResponse.json({ok:true,message:'If an active account matches that email, a reset link will be sent.'});
 }
 if(body.action==='reset'){
  const token=typeof body.token==='string'?body.token:'',password=typeof body.password==='string'?body.password:'';
  if(!/^[a-f0-9]{64}$/.test(token)||password.length<12||password.length>200) return NextResponse.json({error:'Invalid or expired link, or password length is invalid.'},{status:400});
  const tokenHash=digest(token),gate=await rateLimit('staff-reset:complete:'+tokenHash,5,3600);
  if(!gate.allowed) return NextResponse.json({error:'Too many attempts. Try again later.'},{status:429});
  const client=await pool.connect();
  try{
   await client.query('begin');
   const reset=(await client.query('select user_id from staff_password_resets where token_hash=$1 and used_at is null and expires_at>now() for update',[tokenHash])).rows[0];
   if(!reset){await client.query('rollback');return NextResponse.json({error:'Invalid or expired reset link.'},{status:400});}
   const changed=await client.query('update users set password_hash=$1 where id=$2 and active=true',[hash(password),reset.user_id]);
   if(changed.rowCount!==1){await client.query('rollback');return NextResponse.json({error:'Invalid or expired reset link.'},{status:400});}
   await client.query('delete from sessions where user_id=$1',[reset.user_id]);
   await client.query('update staff_password_resets set used_at=now() where user_id=$1 and used_at is null',[reset.user_id]);
   await client.query('commit');
   await logSecurityEvent(req, reset.user_id, 'password_changed');
   return NextResponse.json({ok:true,message:'Password changed. Sign in with your new password.'});
  }catch(error){await client.query('rollback');console.error('Staff password reset failed',error);return NextResponse.json({error:'Unable to reset password.'},{status:500});}
  finally{client.release();}
 }
 return NextResponse.json({error:'Invalid action'},{status:400});
}
