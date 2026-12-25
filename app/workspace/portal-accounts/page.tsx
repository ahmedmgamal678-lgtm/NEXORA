import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import PortalAccounts from './workspace';
export const dynamic = 'force-dynamic';
export default async function Page(){ const user=await currentUser(); if(!user) redirect('/login'); if(user.role!=='admin') redirect('/'); return <PortalAccounts/>; }
