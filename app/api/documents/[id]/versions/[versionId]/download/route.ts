import { NextRequest,NextResponse } from 'next/server';
import { currentUser } from '@/lib/auth';
import { q } from '@/lib/db';
import { getPrivateObject } from '@/lib/object-storage';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(_req:NextRequest,ctx:{params:Promise<{id:string;versionId:string}>}){
 const user=await currentUser();if(!user)return NextResponse.json({error:'Sign in first'},{status:401});
 if(!['admin','manager'].includes(user.role))return NextResponse.json({error:'Manager access required'},{status:403});
 const {id,versionId}=await ctx.params,docId=Number(id),vId=Number(versionId);
 if(!Number.isSafeInteger(docId)||docId<1||!Number.isSafeInteger(vId)||vId<1)return NextResponse.json({error:'Invalid version id'},{status:400});
 const rows=await q('select v.storage_key,v.file_name,v.mime_type from document_versions v join documents d on d.id=v.document_id where v.id=$1 and v.document_id=$2 and d.archived_at is null',[vId,docId]);
 const v=rows[0];if(!v||!String(v.storage_key).startsWith('documents/')||String(v.storage_key).includes('..'))return NextResponse.json({error:'Version not found'},{status:404});
 try{const bytes=await getPrivateObject(v.storage_key),name=String(v.file_name||'document').replace(/[\\r\\n"\\\\]/g,'_');return new NextResponse(bytes,{headers:{'Content-Type':v.mime_type||'application/octet-stream','Content-Length':String(bytes.length),'Content-Disposition':`attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}})}catch{return NextResponse.json({error:'Stored version unavailable'},{status:404})}
}
