import { RecruitmentAction } from "./recruitment-action";
export const labelState=(s:string)=>s.replaceAll("_"," ");
export const options=(values:string[])=>values.map(value=>({value,label:labelState(value)}));
export const reason={name:"reason",label:"Reason / outcome (no sensitive documents)",max:240};
export const reference={name:"reference",label:"Verified internal record reference (no personal data)",max:120};
export function FollowupControl({id,revision,entityType}:{id:string;revision:number;entityType:string}){
  return <RecruitmentAction key={"follow:"+id+":"+revision} action="create_followup" id={id} revision={revision} fixed={{entityType}} label="Create follow-up" fields={[{name:"summary",label:"Next action",max:240},{name:"dueAt",label:"Due date and time (IST)",kind:"datetime"}]} help="A private task for the record’s current assigned staff member. No automatic message is sent."/>
}
