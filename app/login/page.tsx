import { redirect } from 'next/navigation';
import { q } from '@/lib/db';
import { currentUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect('/');
  const first = !(await q('select 1 from users limit 1')).length;
  const { error } = await searchParams;
  return <main className="auth"><form className="card" method="post" action={`/api/auth/${first ? 'setup' : 'login'}`}>
    <h1>NEXORA</h1><p>{first ? 'Create the administrator account' : 'Sign in to continue'}</p>
    {first && <label>Name<input name="name" required /></label>}
    <label>Email<input name="email" type="email" required /></label>
    <label>Password<input name="password" type="password" required minLength={first ? 10 : 1} /></label>
    {!first && <a href="/forgot-password">Forgot password?</a>}\n    {error && <p role="alert">{error === 'wrong' ? 'Email or password is incorrect.' : 'Enter a name, an email and at least 10 characters.'}</p>}
    <button>{first ? 'Create account' : 'Sign in'}</button>
  </form></main>;
}
