import "server-only";
import { randomUUID } from "node:crypto";
import { ID } from "node-appwrite";
import { createRuntimeClient } from "@/server/appwrite/clients";

/** Safe structured event only; no password, session, email, CV, or raw provider error. */
export async function audit(event:{actorId:string;action:"staff.login"|"staff.logout"|"lead.read"|"staff.directory.read"|"professional.read"|"inquiry.read"|"recruitment.read"|"jobs.read"|"verification.read"|"notifications.read"|"commercial.read"; resourceType:"staff"|"employer_lead"|"professional"|"contact_inquiry"|"hiring_requirement"|"candidate_submission"|"follow_up"|"organization"|"job"|"job_application"|"verification_check"|"notification_outbox"|"commercial_case"; resourceId?:string; outcome:"allowed"|"denied"}) {
  const {tables,databaseId}=createRuntimeClient();
  await tables.createRow({databaseId,tableId:"audit_logs",rowId:ID.unique(),permissions:[],data:{
    actorType:"staff",actorId:event.actorId,action:event.action,resourceType:event.resourceType,
    ...(event.resourceId ? {resourceId:event.resourceId}:{}),outcome:event.outcome,correlationId:randomUUID(),occurredAt:new Date().toISOString()
  }});
}
