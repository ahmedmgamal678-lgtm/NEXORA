import {redirect} from 'next/navigation';import {currentUser} from '@/lib/auth';import AuditWorkspace from './workspace';
export const dynamic='force-dynamic';export default async function AuditPage(){const user=await currentUser();if(!user)redirect('/login');if(user.role!=='admin')redirect('/');return <AuditWorkspace userName={user.name}/>;}
