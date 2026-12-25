import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, createHash } from 'node:crypto';
import path from 'node:path';
import { currentUser } from '@/lib/auth';
import { pool, q } from '@/lib/db';
import { putPrivateObject, deletePrivateObject } from '@/lib/object-storage';
import { rateLimit } from '@/lib/rate-limit';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const MAX=12*1024*1024;
const TYPES:Record<string,string[]> = {
 'application/pdf':['.pdf'],'image/png':['.png'],'image/jpeg':['.jpg','.jpeg'],'text/plain':['.txt'],
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':['.docx'],
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['.xlsx']
};
function valid(bytes:Buffer,mime:string){
 if(mime==='application/pdf')return bytes.subarray(0,5).toString()==='%PDF-';
 if(mime==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(mime==='text/plain')return !bytes.subarray(0,4096).includes(0);
 if(mime.includes('officedocument'))return bytes.subarray(0,2).toString()==='PK';
 return false;
}
function originDenied(req:NextRequest){const origin=req.headers.get('origin');if(!origin)return false;try{return new URL(origin).host!==req.headers.get('host')}catch{return true}}
export async function GET(req:NextRequest,ctx:{params:Promise<{id:string}>}){
 if(originDenied(req))return NextResponse.json({error:'Forbidden'},{status:403});
 const user=await currentUser();if(!user)return NextResponse.json({error:'Sign in first'},{status:401});
 if(!['admin','manager'].includes(user.role))return NextResponse.json({error:'Manager access required'},{status:403});
 const id=Number((await ctx.params).id);if(!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:'Invalid document id'},{status:400});
 const rows=await q('select id,version_number,file_name,mime_type,size_bytes,sha256,uploaded_by,created_at from document_versions where document_id=$1 order by version_number desc',[id]);
 return NextResponse.json(rows);
}
export async function POST(req:NextRequest,ctx:{params:Promise<{id:string}>}){
 if(originDenied(req))return NextResponse.json({error:'Forbidden'},{status:403});
 const user=await currentUser();if(!user)return NextResponse.json({error:'Sign in first'},{status:401});
 if(!['admin','manager'].includes(user.role))return NextResponse.json({error:'Manager access required'},{status:403});
 const id=Number((await ctx.params).id);if(!Number.isSafeInteger(id)||id<1)return NextResponse.json({error:'Invalid document id'},{status:400});
 const gate=await rateLimit(`document-upload:${user.id}`,20,3600);if(!gate.allowed)return NextResponse.json({error:'Upload limit reached'},{status:429,headers:{'Retry-After':String(gate.retryAfter)}});
 let form:FormData;try{form=await req.formData()}catch{return NextResponse.json({error:'Invalid upload form'},{status:400})}
 const file=form.get('file');if(!(file instanceof File)||file.size<1||file.size>MAX||file.name.length>255)return NextResponse.json({error:'Choose a file up to 12 MB'},{status:400});
 const mime=file.type,ext=path.extname(file.name).toLowerCase();if(!TYPES[mime]?.includes(ext))return NextResponse.json({error:'Allowed files: PDF, PNG, JPG, TXT, DOCX and XLSX'},{status:415});
 const bytes=Buffer.from(await file.arrayBuffer());if(!valid(bytes,mime))return NextResponse.json({error:'File content does not match its declared type'},{status:415});
 const key=`documents/${randomUUID()}${ext}`,sha=createHash('sha256').update(bytes).digest('hex');let stored=false;
 try{
  await putPrivateObject(key,bytes,mime);stored=true;
  const c=await pool.connect();try{
   await c.query('begin');await c.query("select set_config('app.user_id',$1,true)",[String(user.id)]);
   const locked=await c.query('select id from documents where id=$1 and archived_at is null for update',[id]);
   if(!locked.rowCount){await c.query('rollback');return NextResponse.json({error:'Document not found'},{status:404})}
   const next=await c.query('select coalesce(max(version_number),0)+1 n from document_versions where document_id=$1',[id]);
   const version=Number(next.rows[0].n);
   const inserted=await c.query('insert into document_versions(document_id,version_number,storage_key,file_name,mime_type,size_bytes,sha256,uploaded_by) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,version_number,file_name,mime_type,size_bytes,sha256,uploaded_by,created_at',[id,version,key,file.name,mime,bytes.length,sha,user.id]);
   await c.query('update documents set storage_key=$1,file_name=$2,mime_type=$3,size_bytes=$4,sha256=$5,uploaded_by=$6 where id=$7',[key,file.name,mime,bytes.length,sha,user.id,id]);
   await c.query('commit');return NextResponse.json(inserted.rows[0],{status:201});
  }catch(e){await c.query('rollback');throw e}finally{c.release()}
 }catch(e){if(stored)await deletePrivateObject(key).catch(()=>undefined);console.error(e);return NextResponse.json({error:'Could not save document version'},{status:500})}
}
