import { NextRequest, NextResponse } from 'next/server';
import { endPortalSession } from '@/lib/auth';
export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) {
    return new NextResponse('Forbidden', { status: 403 });
  }
  const token = req.cookies.get('nexora_portal_session')?.value ?? '';
  await endPortalSession(token);
  const res = NextResponse.redirect(new URL('/portal/login', req.url), 303);
  res.cookies.delete('nexora_portal_session');
  return res;
}
