import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (user.role !== 'admin') return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  const rows = await q(`select e.id,e.event,e.ip_address,e.user_agent,e.created_at,u.name user_name,u.email
    from security_events e left join users u on u.id=e.staff_user_id
    order by e.created_at desc limit 250`);
  return NextResponse.json(rows);
}
