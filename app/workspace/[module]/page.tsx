import { redirect, notFound } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import ModuleWorkspace, { type ModuleKey } from './workspace';
export const dynamic = 'force-dynamic';
const modules = ['leads','projects','tasks','team','proposals','contracts','invoices','payments','expenses','documents','quality','stages'] as const;
export default async function ModulePage({params}:{params:Promise<{module:string}>}) {
 const user=await currentUser(); if(!user) redirect('/login');
 const {module}=await params; if(!modules.includes(module as ModuleKey)) notFound();
 if(['invoices','payments','expenses'].includes(module) && user.role!=='admin') notFound();
 if(module==='team' && user.role!=='admin') notFound();
 if(module==='quality' && user.role==='member') notFound();
 return <ModuleWorkspace module={module as ModuleKey} userName={user.name} role={user.role}/>;
}
