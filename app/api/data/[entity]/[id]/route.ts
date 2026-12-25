import { NextRequest } from 'next/server';
import { handle } from '@/lib/http';
type C = { params: Promise<{ entity: string; id: string }> };
export const PATCH = async (r: NextRequest, c: C) => { const p = await c.params; return handle(r, p.entity, 'update', p.id); };
export const DELETE = async (r: NextRequest, c: C) => { const p = await c.params; return handle(r, p.entity, 'remove', p.id); };
