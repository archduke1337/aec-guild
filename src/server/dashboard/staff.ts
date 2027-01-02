import "server-only";
import {collectDashboard,type DashboardItem} from "./collect";
import {listLeads} from "@/server/repositories/leads";
import {listProfessionals} from "@/server/repositories/professionals";
import {listStaffProfiles} from "@/server/repositories/staff";
import {listRequirements,listFollowups,listSubmissions} from "@/server/recruitment/views";
import {listStaffJobs} from "@/server/jobs/views";
import {listChecks} from "@/server/verification/views";
import {listCommercialCases} from "@/server/commercial/views";
const item=(path:string,id:string,label:string,status:string):DashboardItem=>({id,label,status,href:"/workspace/"+path+"/"+encodeURIComponent(id)});
export function staffDashboard(modules:{path:string;ready:boolean}[]){
 return collectDashboard(modules,{
  leads:async()=>{const r=await listLeads(1);return r.kind==="allowed"?r.rows.map(x=>item("leads",x.id,x.companyName+" · "+x.roleTitle,x.status)):null;},
  professionals:async()=>{const r=await listProfessionals(1);return r?r.rows.map(x=>item("professionals",x.id,x.fullName,x.status)):null;},
  recruitment:async()=>{const r=await listSubmissions(1);return r?r.rows.map(x=>item("recruitment",x.id,x.name+" · "+x.mandate,x.stage)):null;},
  requirements:async()=>{const r=await listRequirements(1);return r?r.rows.map(x=>item("requirements",x.id,x.title,x.status)):null;},
  jobs:async()=>{const r=await listStaffJobs(1);return r?r.rows.map(x=>item("jobs",x.id,x.title,x.status)):null;},
  verification:async()=>{const r=await listChecks(1);return r?r.rows.map(x=>item("verification",x.id,x.candidate+" · "+x.type,x.status)):null;},
  commercial:async()=>{const r=await listCommercialCases(1);return r?r.rows.map(x=>item("commercial",x.id,x.organization+" · "+x.mandate,x.status)):null;},
  staff:async()=>{const r=await listStaffProfiles();return r?r.profiles.map(x=>({...item("staff",x.id,x.name,x.active?"active":x.enrolled?"suspended":"provisioning incomplete"),href:"/workspace/staff"})):null;},
  "follow-ups":async()=>{const r=await listFollowups(1);return r?r.rows.map(x=>({...item("follow-ups",x.id,x.summary,x.overdue?"overdue":x.status),href:"/workspace/follow-ups"})):null;},
 });
}
