import { NextRequest, NextResponse } from 'next/server';
import { currentUser } from './auth';
import { run, Fail } from './crud';
import { rateLimit } from './rate-limit';
export async function handle(req: NextRequest, entity: string, op: 'list' | 'create' | 'update' | 'remove', id?: string) {
  try {
    const origin = req.headers.get('origin');
    if (origin && new URL(origin).host !== req.headers.get('host')) throw new Fail(403, 'Cross-site request');
    const user = await currentUser();
    if (!user) throw new Fail(401, 'Sign in first');
    const gate = await rateLimit(`api:${user.id}:${entity}:${op}`, op === 'list' ? 120 : 35, 60);
    if (!gate.allowed) return NextResponse.json({ error: 'Too many requests. Please wait and try again.' }, { status: 429, headers: { 'Retry-After': String(gate.retryAfter) } });
    let body = {};
    if (op === 'create' || op === 'update') {
      body = await req.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Fail(400, 'Send a JSON object');
    }
    return NextResponse.json(await run(user, entity, op, id === undefined ? undefined : Number(id), body), { status: op === 'create' ? 201 : 200 });
  } catch (err) {
    if (err instanceof Fail) return NextResponse.json({ error: err.message }, { status: err.code });
    console.error(err);
    return NextResponse.json({ error: 'Server error' }, { status: 500 });
  }
}
