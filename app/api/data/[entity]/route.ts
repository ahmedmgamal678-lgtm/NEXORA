import { NextRequest } from 'next/server';
import { handle } from '@/lib/http';
type C = { params: Promise<{ entity: string }> };
export const GET = async (r: NextRequest, c: C) => handle(r, (await c.params).entity, 'list');
export const POST = async (r: NextRequest, c: C) => handle(r, (await c.params).entity, 'create');
