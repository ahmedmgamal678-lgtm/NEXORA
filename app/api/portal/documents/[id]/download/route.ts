import { NextRequest, NextResponse } from 'next/server';
import { getPrivateObject } from '@/lib/object-storage';
import { currentPortalUser } from '@/lib/auth';
import { q } from '@/lib/db';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentPortalUser();
  if (!user) return NextResponse.json({ error: 'Sign in first' }, { status: 401 });
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id < 1) return NextResponse.json({ error: 'Invalid document id' }, { status: 400 });
  const doc = (await q(`select d.storage_key,d.file_name,d.mime_type from documents d
    left join projects p on p.id=d.project_id
    where d.id=$1 and d.archived_at is null and d.shared_with_client=true
      and (d.client_id=$2 or p.client_id=$2)`, [id, user.client_id]))[0];
  if (!doc || !doc.storage_key || !String(doc.storage_key).startsWith('documents/') || String(doc.storage_key).includes('..')) return NextResponse.json({ error: 'Document not found' }, { status: 404 });
  try {
    const bytes = await getPrivateObject(doc.storage_key);
    const safeName = String(doc.file_name || 'document').replace(/[\r\n"\\]/g, '_');
    return new NextResponse(bytes, { headers: { 'Content-Type': doc.mime_type || 'application/octet-stream', 'Content-Length': String(bytes.length), 'Content-Disposition': `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' } });
  } catch { return NextResponse.json({ error: 'Stored file is unavailable in private object storage' }, { status: 404 }); }
}
