import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function PortalLogin({ searchParams }: { searchParams: Promise<{ error?: string; reset?: string; invited?: string }> }) {
  if (await currentPortalUser()) redirect('/portal');
  const { error, reset, invited } = await searchParams;
  return <main className="auth"><form className="card" method="post" action="/api/portal/login"><h1>NEXORA</h1><p>Client Portal</p>
    <label>Email<input name="email" type="email" required autoComplete="username" /></label>
    <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
    {invited && <p role="status">Your portal account is active. Sign in with the password you just created.</p>}{reset && <p role="status">Your password has been updated. Sign in with your new password.</p>}{error === 'limited' ? <p role="alert">Too many sign-in attempts. Please wait a little and try again.</p> : error ? <p role="alert">Email or password is incorrect.</p> : null}<button>Sign in</button><a href="/portal/password-reset">Forgot password?</a><a href="/login">Staff sign in</a>
  </form></main>;
}
