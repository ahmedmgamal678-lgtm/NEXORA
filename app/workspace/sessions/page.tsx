import {redirect} from 'next/navigation';
import {currentUser} from '@/lib/auth';
import SessionsWorkspace from './workspace';
export const dynamic='force-dynamic';
export default async function SessionsPage(){
 const user=await currentUser();
 if(!user) redirect('/login');
 return <SessionsWorkspace userName={user.name}/>;
}
