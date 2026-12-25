import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, createHash } from 'node:crypto';
import path from 'node:path';
import { deletePrivateObject, putPrivateObject } from '@/lib/object-storage';
import { currentUser } from '@/lib/auth';
import { pool, q } from '@/lib/db';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX = 12 * 1024 * 1024;
const TYPES: Record<string, { mime: string; ext: string[] }> = {
  'application/pdf': { mime: 'application/pdf', ext: ['.pdf'] },
  'image/png': { mime: 'image/png', ext: ['.png'] },
  'image/jpeg': { mime: 'image/jpeg', ext: ['.jpg', '.jpeg'] },
  'text/plain': { mime: 'text/plain', ext: ['.txt'] },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ext: ['.docx'] },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ext: ['.xlsx'] },
};
function validSignature(bytes: Buffer, mime: string) {
  if (mime === 'application/pdf') return bytes.subarray(0, 5).toString() === '%PDF-';
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'text/plain') return !bytes.subarray(0, 4096).includes(0);
  if (mime.includes('officedocument')) return bytes.subarray(0, 2).toString() === 'PK';
  return false;
}
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ error: 'Cross-site request' }, { status: 403 });
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  if (!['admin', 'manager'].includes(user.role)) return NextResponse.json({ error: 'Manager access required' }, { status: 403 });
  const contentLength = Number(req.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX + 256 * 1024) {
    return NextResponse.json({ error: 'Upload request exceeds the 12 MB file limit' }, { status: 413 });
  }
  const gate = await rateLimit(`document-upload:${user.id}`, 20, 60 * 60);
  if (!gate.allowed) return NextResponse.json({ error: 'Upload limit reached. Try again later.' }, { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } });
  let form: FormData;
  try { form = await req.formData(); } catch { return NextResponse.json({ error: 'Invalid upload form' }, { status: 400 }); }
  const file = form.get('file');
  const name = String(form.get('name') || '').trim();
  const category = String(form.get('category') || 'general').trim().slice(0, 80);
  const clientRaw = String(form.get('client_id') || '').trim();
  const projectRaw = String(form.get('project_id') || '').trim();
  const clientId = clientRaw ? Number(clientRaw) : null;
  const projectId = projectRaw ? Number(projectRaw) : null;
  if (!(file instanceof File) || !name || name.length > 180 || file.name.length > 255 || file.size < 1 || file.size > MAX || (!clientId && !projectId) || (clientId && (!Number.isInteger(clientId) || clientId < 1)) || (projectId && (!Number.isInteger(projectId) || projectId < 1))) {
    return NextResponse.json({ error: 'Provide a name, a client or project, and a file up to 12 MB' }, { status: 400 });
  }
  const mime = file.type;
  const rule = TYPES[mime];
  const ext = path.extname(file.name).toLowerCase();
  if (!rule || !rule.ext.includes(ext)) return NextResponse.json({ error: 'Allowed files: PDF, PNG, JPG, TXT, DOCX and XLSX' }, { status: 415 });
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!validSignature(bytes, mime)) return NextResponse.json({ error: 'File content does not match its declared type' }, { status: 415 });
  if (projectId) {
    const rows = await q('select client_id from projects where id=$1 and archived_at is null', [projectId]);
    if (!rows[0] || (clientId && Number(rows[0].client_id) !== clientId)) return NextResponse.json({ error: 'Project/client relationship not found' }, { status: 400 });
  }
  if (clientId) {
    const rows = await q('select id from clients where id=$1 and archived_at is null', [clientId]);
    if (!rows[0]) return NextResponse.json({ error: 'Client not found' }, { status: 400 });
  }
  const key = `documents/${randomUUID()}${ext}`;
  let objectUploaded = false;
  try {
    await putPrivateObject(key, bytes, mime);
    objectUploaded = true;
    const sha = createHash('sha256').update(bytes).digest('hex');
    const conn = await pool.connect();
    try {
      await conn.query('begin');
      await conn.query("select set_config('app.user_id',$1,true)", [String(user.id)]);
      const result = await conn.query(`insert into documents(client_id,project_id,name,category,storage_key,uploaded_by,file_name,mime_type,size_bytes,sha256)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id,name,file_name,mime_type,size_bytes,created_at`,
        [clientId, projectId, name, category || 'general', key, user.id, file.name.slice(0, 255), mime, bytes.length, sha]);
      const doc = result.rows[0];
      await conn.query(`insert into document_versions(document_id,version_number,storage_key,file_name,mime_type,size_bytes,sha256,uploaded_by) values($1,1,$2,$3,$4,$5,$6,$7)`, [doc.id, key, file.name.slice(0,255), mime, bytes.length, sha, user.id]);
      await conn.query('commit');
      return NextResponse.json(result.rows[0], { status: 201 });
    } catch (error) {
      await conn.query('rollback');
      throw error;
    } finally { conn.release(); }
  } catch (error) {
    if (objectUploaded) await deletePrivateObject(key).catch(() => undefined);
    console.error(error);
    return NextResponse.json({ error: 'Could not save document metadata or upload file' }, { status: 500 });
  }
}
