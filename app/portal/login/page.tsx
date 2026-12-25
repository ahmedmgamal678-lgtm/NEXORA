import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function PortalLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentPortalUser()) redirect('/portal');
  const { error } = await searchParams;
  return <main className="auth"><form className="card" method="post" action="/api/portal/login"><h1>NEXORA</h1><p>Client Portal</p>
    <label>Email<input name="email" type="email" required autoComplete="username" /></label>
    <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
    {error && <p role="alert">Email or password is incorrect.</p>}<button>Sign in</button><a href="/login">Staff sign in</a>
  </form></main>;
}
