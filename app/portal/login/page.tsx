import { redirect } from 'next/navigation';
import { currentPortalUser } from '@/lib/auth';
export const dynamic = 'force-dynamic';
export default async function PortalLogin({ searchParams }: { searchParams: Promise<{ error?: string; otp?: string; email?: string; sent?: string }> }) {
  if (await currentPortalUser()) redirect('/portal');
  const { error, otp, email, sent } = await searchParams;
  const safeEmail = typeof email === 'string' ? email.slice(0, 254) : '';
  return <main className="auth"><form className="card" method="post" action="/api/portal/login"><h1>NEXORA</h1><p>Client Portal</p>
    {otp === '1' ? <>
      <input type="hidden" name="action" value="verify" />
      <input type="hidden" name="email" value={safeEmail} />
      <p>Enter the 6-digit code sent to your email. The code expires in 10 minutes.</p>
      {sent && <p role="status">If this email belongs to an active client account, a sign-in code has been sent.</p>}
      <label>Verification code<input name="code" type="text" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required autoComplete="one-time-code" /></label>
      <button>Verify and continue</button>
      <p><a href="/portal/login">Use another email</a></p>
    </> : <>
      <input type="hidden" name="action" value="request" />
      <p>Enter your registered email. We will send you a one-time sign-in code. No password needed.</p>
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <button>Send sign-in code</button>
    </>}
    {error === 'limited' ? <p role="alert">Too many attempts. Please wait and try again.</p> : error === 'delivery' ? <p role="alert">We could not send your code right now. Please contact the NEXORA team.</p> : error ? <p role="alert">The code is incorrect or expired. Request a new code.</p> : null}
    <a href="/login">Staff sign in</a>
  </form></main>;
}
