import { redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import DocumentsWorkspace from './workspace';
export const dynamic = 'force-dynamic';
export default async function DocumentsPage() {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (!['admin', 'manager'].includes(user.role)) redirect('/');
  return <DocumentsWorkspace userName={user.name} role={user.role} />;
}
