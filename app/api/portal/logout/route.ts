import { NextRequest, NextResponse } from 'next/server';
import { endPortalSession } from '@/lib/auth';
export async function POST(req: NextRequest) {
  const token = req.cookies.get('nexora_portal_session')?.value ?? '';
  await endPortalSession(token);
  const res = NextResponse.redirect(new URL('/portal/login', req.url), 303);
  res.cookies.delete('nexora_portal_session');
  return res;
}
