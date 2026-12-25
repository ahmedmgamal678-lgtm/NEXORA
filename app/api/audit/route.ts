import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
export const dynamic='force-dynamic';
export async function GET(){
 const user=await currentUser(); if(!user) return NextResponse.json({error:'Sign in first'},{status:401});
 if(user.role!=='admin') return NextResponse.json({error:'Admin access required'},{status:403});
 const rows=await q(`select a.id,a.action,a.table_name,a.before,a.after,a.at,u.name as user_name,u.email from audit_logs a left join users u on u.id=a.user_id order by a.at desc limit 250`);
 return NextResponse.json(rows);
}
