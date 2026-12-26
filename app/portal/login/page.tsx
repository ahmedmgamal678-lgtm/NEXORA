import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function PortalLogin({ searchParams }: { searchParams: Promise<{ error?: string; invited?: string }> }) {
  if (await currentPortalUser()) redirect('/portal');
  const { error, invited } = await searchParams;
  return <main className="auth"><form className="card" method="post" action="/api/portal/login">
    <h1>NEXORA</h1><p>Client Portal</p>
    {invited === '1' && <p role="status">Your password has been set. You can now sign in.</p>}
    <p>Sign in with the email and password provided by your NEXORA contact.</p>
    <label>Email<input name="email" type="email" required maxLength={254} autoComplete="username" /></label>
    <label>Password<input name="password" type="password" required maxLength={1024} autoComplete="current-password" /></label>
    <button>Sign in</button>
    {error === 'limited' ? <p role="alert">Too many attempts. Please wait and try again.</p> : error === 'credentials' ? <p role="alert">The email or password is incorrect, or the account is inactive.</p> : error ? <p role="alert">Please enter a valid email and password.</p> : null}
    <a href="/login">Staff sign in</a>
  </form></main>;
}
