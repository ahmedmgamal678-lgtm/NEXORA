import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { pool } from '@/lib/db';
import { refreshNotifications } from '@/lib/notifications';
export const dynamic = 'force-dynamic';
export async function GET(_req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({error:'Sign in first'}, {status:401});
  try {
    await refreshNotifications(user);
    const result = await pool.query(`select id,kind,title,message,href,read_at,created_at from notifications where user_id=$1 order by created_at desc limit 100`, [user.id]);
    return NextResponse.json(result.rows);
  } catch (error) {
    console.error(error);
    return NextResponse.json({error:'Unable to load notifications'}, {status:500});
  }
}
