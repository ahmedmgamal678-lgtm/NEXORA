import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
export async function PATCH(_req: NextRequest, context: {params: Promise<{id:string}>}) {
  const origin = _req.headers.get('origin');
  if (origin && new URL(origin).host !== _req.headers.get('host')) return NextResponse.json({error:'Cross-site request'}, {status:403});
  const user = await currentUser();
  if (!user) return NextResponse.json({error:'Sign in first'}, {status:401});
  const {id} = await context.params;
  if (!/^\d+$/.test(id)) return NextResponse.json({error:'Invalid notification'}, {status:400});
  const result = await pool.query('update notifications set read_at=coalesce(read_at,now()) where id=$1 and user_id=$2 returning id,read_at', [id,user.id]);
  if (!result.rowCount) return NextResponse.json({error:'Notification not found'}, {status:404});
  return NextResponse.json(result.rows[0]);
}
