import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import TeamProfiles from './workspace';
export const dynamic = 'force-dynamic';
export default async function TeamProfilesPage(){
  const user = await currentUser();
  if (!user) redirect('/login');
  if (user.role === 'member') redirect('/');
  return <TeamProfiles userName={user.name} role={user.role}/>;
}
