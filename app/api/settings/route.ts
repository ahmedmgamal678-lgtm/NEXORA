import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
export const dynamic = 'force-dynamic';
export async function GET(){
 const user=await currentUser(); if(!user) return NextResponse.json({error:'Sign in first'},{status:401});
 if(user.role!=='admin') return NextResponse.json({error:'Admin access required'},{status:403});
 const rows=await q('select key,value,updated_at from app_settings order by key');
 return NextResponse.json(Object.fromEntries(rows.map((r:any)=>[r.key,{...r.value,updated_at:r.updated_at}])));
}
export async function PUT(req:NextRequest){
 const origin=req.headers.get('origin'); if(origin && new URL(origin).host!==req.headers.get('host')) return NextResponse.json({error:'Cross-site request'},{status:403});
 const user=await currentUser(); if(!user) return NextResponse.json({error:'Sign in first'},{status:401});
 if(user.role!=='admin') return NextResponse.json({error:'Admin access required'},{status:403});
 const body=await req.json().catch(()=>null); if(!body || typeof body!=='object') return NextResponse.json({error:'Invalid settings'},{status:400});
 const company=body.company; const preferences=body.preferences;
 if(!company || typeof company.name!=='string' || !company.name.trim() || company.name.length>120 || typeof company.tagline!=='string' || company.tagline.length>180 || !['EGP','USD','EUR','SAR','AED'].includes(company.currency) || !['Africa/Cairo','UTC','Europe/London','Asia/Riyadh','Asia/Dubai'].includes(company.timezone)) return NextResponse.json({error:'Check company name, tagline, currency and timezone'},{status:400});
 if(!preferences || !['DD/MM/YYYY','MM/DD/YYYY','YYYY-MM-DD'].includes(preferences.date_format) || !['Saturday','Sunday','Monday'].includes(preferences.week_starts)) return NextResponse.json({error:'Invalid preferences'},{status:400});
 await q(`insert into app_settings(key,value,updated_by,updated_at) values ('company',$1::jsonb,$2,now()),('preferences',$3::jsonb,$2,now()) on conflict(key) do update set value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`,[JSON.stringify({name:company.name.trim(),tagline:company.tagline.trim(),email:String(company.email||'').slice(0,254),phone:String(company.phone||'').slice(0,40),address:String(company.address||'').slice(0,300),currency:company.currency,timezone:company.timezone}),user.id,JSON.stringify({date_format:preferences.date_format,week_starts:preferences.week_starts})]);
 return NextResponse.json({ok:true});
}
