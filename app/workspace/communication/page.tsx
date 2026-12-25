import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import CommunicationWorkspace from './workspace';
export const dynamic='force-dynamic';
export default async function CommunicationPage(){const user=await currentUser();if(!user)redirect('/login');if(!['admin','manager'].includes(user.role))redirect('/');return <CommunicationWorkspace userName={user.name} role={user.role}/>;}
