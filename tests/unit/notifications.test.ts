import {describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,now} from "../helpers/recruitment-fixture";
import {expedite,retrySchema} from "@/server/notifications/monitor";
import {stableRowId} from "@/domains/intake/plan";
function setup(){
 const f=fixture(),payloadRef="receipt",id=stableRowId(payloadRef+":staff"),nextAttemptAt=new Date(now+600000).toISOString();
 const row={teamId:"team",eventKey:"intake:"+payloadRef+":staff",channel:"staff_email",recipientRef:"team",templateKey:"intake_received",payloadRef,status:"retry_wait",attempts:1,nextAttemptAt,providerMessageId:stableRowId("aec-mail:"+id),lastErrorCode:"NO_APPROVED_RECIPIENT"};
 f.set("notification_outbox",id,row);
 const command=retrySchema.parse({action:"retry_intake_notification",op:randomUUID(),id,revision:1,expectedNextAttemptAt:nextAttemptAt});
 return {...f,id,row,command};
}
describe("Notification monitor retry",()=>{
 it("only manager can expedite eligible staff retry; no reset/re-send; exact replay",async()=>{
  const f=setup();
  expect(await expedite(f.db,recruiter,f.command,now)).toEqual({kind:"denied"});
  expect(await expedite(f.db,manager,f.command,now)).toEqual({kind:"saved"});
  expect(f.get("notification_outbox",f.id)).toMatchObject({status:"retry_wait",attempts:1,providerMessageId:f.row.providerMessageId,nextAttemptAt:new Date(now).toISOString()});
  expect(await expedite(f.db,manager,f.command,now)).toEqual({kind:"replayed"});
  expect(await expedite(f.db,manager,{...f.command,op:randomUUID()},now)).toEqual({kind:"conflict"});
 });
 it("denies foreign, leased, permanent, ambiguous and rate-limited deliveries",async()=>{
  const f=setup();f.set("notification_outbox",f.id,{...f.row,teamId:"other"});
  expect(await expedite(f.db,manager,f.command,now)).toEqual({kind:"denied"});
  for(const change of [{status:"leased"},{status:"permanently_failed"},{lastErrorCode:"PROVIDER_UNCONFIRMED"},{lastErrorCode:"PROVIDER_RATE_LIMIT"},{leaseToken:"active-lease"}]){
    f.set("notification_outbox",f.id,{...f.row,...change});expect(await expedite(f.db,manager,f.command,now)).toEqual({kind:"blocked"});
  }
 });
});
