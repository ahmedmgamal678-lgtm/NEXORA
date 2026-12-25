import { NextRequest, NextResponse } from 'next/server';
import { currentUser, sessionTokenHash } from '@/lib/auth';
import { q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';
export const dynamic = 'force-dynamic';
function sameOrigin(req: NextRequest) {
  const origin = req.headers.get('origin');
  return !origin || new URL(origin).host === req.headers.get('host');
}
export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({error:'Sign in first'}, {status:401});
  const token = req.cookies.get('session')?.value ?? '';
  const rows = await q(`select id,device_label,user_agent,ip_address,created_at,last_seen_at,expires_at,
    token_hash=$2 as is_current from sessions
    where user_id=$1 and expires_at>now() order by last_seen_at desc limit 50`, [user.id, sessionTokenHash(token)]);
  return NextResponse.json({sessions: rows});
}
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({error:'Cross-site request'}, {status:403});
  const user = await currentUser();
  if (!user) return NextResponse.json({error:'Sign in first'}, {status:401});
  const gate = await rateLimit(`sessions:revoke-others:${user.id}`, 5, 60 * 60);
  if (!gate.allowed) return NextResponse.json({error:'Too many requests. Try again later.'},{status:429,headers:{'Retry-After':String(gate.retryAfter)}});
  const token = req.cookies.get('session')?.value ?? '';
  await q('delete from sessions where user_id=$1 and token_hash<>$2',[user.id,sessionTokenHash(token)]);
  return NextResponse.json({ok:true});
}
