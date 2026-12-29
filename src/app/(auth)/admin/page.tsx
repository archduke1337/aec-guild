import { redirect } from "next/navigation";
import { currentStaff } from "@/server/auth/session";
import { authorize } from "@/server/authorization/policy";
export const dynamic="force-dynamic";
export default async function Page(){
  const session=await currentStaff();
  if(session.status!=="authenticated")redirect("/workspace/login");
  if(!authorize(session.actor,"staff.manage"))redirect("/workspace");
  redirect("/workspace/staff");
}
