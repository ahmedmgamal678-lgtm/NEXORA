'use client';
import {useState} from 'react';
export default function ForgotPasswordWorkspace({token}:{token:string}){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirm,setConfirm]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[done,setDone]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setStatus('');try{
  const reset=Boolean(token);
  if(reset&&password!==confirm) throw Error('Passwords do not match.');
  const r=await fetch('/api/account/password-reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(reset?{action:'reset',token,password}:{action:'request',email})});
  const d=await r.json();if(!r.ok)throw Error(d.error||'Request failed');setStatus(d.message||'Done');if(reset)setDone(true);
 }catch(e){setStatus(e instanceof Error?e.message:'Request failed')}finally{setBusy(false)}}
 return <main className="auth"><form className="card" onSubmit={submit}><h1>NEXORA</h1><h2>{token?'Choose a new password':'Reset your password'}</h2>{token?<><label>New password<input type="password" autoComplete="new-password" minLength={12} maxLength={200} required value={password} onChange={e=>setPassword(e.target.value)}/></label><label>Confirm new password<input type="password" autoComplete="new-password" minLength={12} maxLength={200} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label></>:<><p>Enter your staff account email. If an active account matches, we’ll send a one-time reset link.</p><label>Email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label></>}<button disabled={busy||done}>{busy?'Please wait…':token?'Set new password':'Send reset link'}</button>{status&&<p role="status">{status}</p>}<a href="/login">Back to sign in</a></form></main>;
}
