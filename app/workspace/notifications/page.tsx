import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import NotificationsWorkspace from './workspace';
export const dynamic = 'force-dynamic';
export default async function NotificationsPage(){
 const user=await currentUser(); if(!user) redirect('/login');
 return <NotificationsWorkspace userName={user.name} role={user.role}/>;
}
