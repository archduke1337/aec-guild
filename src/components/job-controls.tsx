import { RecruitmentAction,type ActionField } from "./recruitment-action";
import { workModes,employmentTypes } from "@/domains/jobs/contracts";
import { options } from "./recruitment-controls";
import type { ComponentProps } from "react";
export function JobAction(props:Omit<ComponentProps<typeof RecruitmentAction>,"endpoint">){
  return <RecruitmentAction {...props} endpoint="/api/v1/staff/jobs"/>;
}
const istInput=(date:string)=>new Date(Date.parse(date)+330*60000).toISOString().slice(0,16);
export const jobFields=(defaults?:{title:string;city:string;mode?:string;employmentType?:string;expMin?:number;expMax?:number;description?:string;expiresAt?:string}):ActionField[]=>[
  {name:"publicTitle",label:"Public role title",defaultValue:defaults?.title,max:120},
  {name:"city",label:"Job location",defaultValue:defaults?.city,max:120},
  {name:"mode",label:"Work arrangement",kind:"select",options:options([...workModes]),defaultValue:defaults?.mode},
  {name:"employmentType",label:"Employment type",kind:"select",options:options([...employmentTypes]),defaultValue:defaults?.employmentType},
  {name:"expMinMonths",label:"Minimum experience (months)",kind:"number",min:0,max:600,defaultValue:defaults?.expMin??0},
  {name:"expMaxMonths",label:"Maximum experience (months)",kind:"number",min:0,max:600,defaultValue:defaults?.expMax??60},
  {name:"publicDescription",label:"Approved public job description (plain text; no private contact details)",kind:"textarea",max:4000,defaultValue:defaults?.description},
  {name:"expiresAt",label:"Application closing date and time (IST; within 90 days)",kind:"datetime",defaultValue:defaults?.expiresAt?istInput(defaults.expiresAt):undefined},
];
