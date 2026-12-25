import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function PortalPasswordReset({ searchParams }: { searchParams: Promise<{ token?: string; error?: string; sent?: string }> }) {
  if (await currentPortalUser()) redirect('/portal');
  const { token, error, sent } = await searchParams;
  const validToken = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
  return <main className="auth"><form className="card" method="post" action="/api/portal/password-reset">
    <h1>NEXORA</h1><p>Client Portal · Password Recovery</p>
    {validToken ? <>
      <input type="hidden" name="action" value="reset" />
      <input type="hidden" name="token" value={token} />
      <label>New password<input name="password" type="password" required minLength={12} maxLength={1024} autoComplete="new-password" /></label>
      <p className="empty">Use at least 12 characters. Reset links expire after 30 minutes and can only be used once.</p>
      <button>Set new password</button>
    </> : <>
      <input type="hidden" name="action" value="request" />
      <p>Enter the email address associated with your client portal account. If the account exists and email delivery is configured, we will send a reset link.</p>
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <button>Send reset link</button>
    </>}
    {sent && <p role="status">If an active account matches that email and email delivery is configured, a reset link will arrive shortly.</p>}
    {error === 'limited' ? <p role="alert">Too many attempts. Please wait and try again.</p> : error ? <p role="alert">That reset link is invalid or expired. Request a new one.</p> : null}
    <a href="/portal/login">Back to client sign in</a>
  </form></main>;
}
