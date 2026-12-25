import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import TeamOverview from './workspace';
export const dynamic = 'force-dynamic';
export default async function TeamOverviewPage(){const user=await currentUser();if(!user)redirect('/login');if(user.role==='member')redirect('/');return <TeamOverview userName={user.name} role={user.role}/>;}
