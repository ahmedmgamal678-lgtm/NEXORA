import {redirect} from 'next/navigation';
import {currentUser} from '@/lib/auth';
import SettingsWorkspace from './workspace';
export const dynamic='force-dynamic';
export default async function SettingsPage(){const user=await currentUser();if(!user)redirect('/login');if(user.role!=='admin')redirect('/');return <SettingsWorkspace userName={user.name}/>;}
