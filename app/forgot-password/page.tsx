import ForgotPasswordWorkspace from './workspace';
export const dynamic='force-dynamic';
export default async function ForgotPasswordPage({searchParams}:{searchParams:Promise<{token?:string}>}){
 const {token}=await searchParams;
 return <ForgotPasswordWorkspace token={token??''}/>;
}
