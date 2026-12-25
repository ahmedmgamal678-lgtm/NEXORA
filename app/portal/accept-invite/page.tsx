export const dynamic = 'force-dynamic';

export default async function AcceptPortalInvite({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  const validToken = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
  return <main className="auth"><form className="card" method="post" action="/api/portal/accept-invite">
    <h1>NEXORA</h1><p>Activate your Client Portal access</p>
    {validToken ? <>
      <input type="hidden" name="token" value={token} />
      <label>Create password<input name="password" type="password" required minLength={12} maxLength={1024} autoComplete="new-password" /></label>
      <p className="empty">Use at least 12 characters. This invitation expires after 7 days and can only be used once.</p>
      <button>Activate account</button>
    </> : <p role="alert">This invitation link is missing or invalid. Ask your NEXORA contact to send a new invitation.</p>}
    {error === 'limited' && <p role="alert">Too many attempts. Please wait and try again.</p>}
    <a href="/portal/login">Client portal sign in</a>
  </form></main>;
}
