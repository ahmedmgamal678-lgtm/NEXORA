import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import ClientsWorkspace from './workspace';
export const dynamic = 'force-dynamic';
export default async function ClientsPage() {
 const user = await currentUser();
 if (!user) redirect('/login');
 if (!['admin','manager'].includes(user.role)) redirect('/');
 return <ClientsWorkspace userName={user.name} />;
}
