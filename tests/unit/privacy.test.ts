import { beforeEach,describe,expect,it,vi } from "vitest";
const m=vi.hoisted(()=>({session:vi.fn(),get:vi.fn(),list:vi.fn(),create:vi.fn(),update:vi.fn(),start:vi.fn(),finish:vi.fn()}));
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:m.session}));
vi.mock("@/server/auth/resolve",()=>({providerCode:(error:{code?:number})=>error.code}));
vi.mock("@/server/appwrite/clients",()=>({createRuntimeClient:()=>({databaseId:"db",tables:{getRow:m.get,listRows:m.list,createRow:m.create,updateRow:m.update,createTransaction:m.start,updateTransaction:m.finish}})}));
vi.mock("@/server/security/audit",()=>({audit:vi.fn()}));
import { withdrawConsent,withdrawInput } from "@/server/governance/privacy";
const actor={userId:"manager",teamId:"team",roles:["manager"],active:true,displayName:"Synthetic"};
const date="2026-12-28T00:00:00Z",ref="AG-302254dc-dfa5-4256-9e20-1ba26a7f8fab";
const request={$id:"request",teamId:"team",name:"Synthetic",email:"synthetic@example.invalid",category:"privacy_withdrawal",message:"Please withdraw my consent.",status:"new",relatedRef:ref,privacyPurpose:"recruitment_processing",$createdAt:date};
const receipt={$id:"receipt",teamId:"team",ref,kind:"professional",createdProfessionalId:"candidate"};
const grant={$id:"grant",teamId:"team",subjectType:"professional",subjectId:"candidate",purpose:"recruitment_processing",policyVersion:"v1",status:"granted",grantedAt:date};
let subject={ $id:"candidate",teamId:"team",email:request.email },committed=false,commitFails=false;
beforeEach(()=>{
  vi.resetAllMocks();committed=false;commitFails=false;subject={ $id:"candidate",teamId:"team",email:request.email };
  m.session.mockResolvedValue({status:"authenticated",actor});
  m.start.mockResolvedValue({$id:"txn"});
  m.get.mockImplementation(async({tableId,rowId})=>{
    if(tableId==="contact_inquiries")return {...request,status:committed?"closed":"new"};
    if(tableId==="professionals")return subject;
    if(tableId==="consent_records"&&committed){
      const event=m.create.mock.calls.find(([arg])=>arg.tableId==="consent_records")?.[0];
      if(event&&event.rowId===rowId)return {$id:rowId,...event.data};
    }
    throw {code:404};
  });
  m.list.mockImplementation(async({tableId,queries})=>{
    if(tableId==="intake_submissions")return {rows:[receipt],total:1};
    if(queries.join(" ").includes("contact_request_processing"))return {rows:[{...grant,$id:"request-grant",subjectType:"contact_inquiry",subjectId:"request",purpose:"contact_request_processing"}],total:1};
    return {rows:[grant],total:1};
  });
  m.create.mockResolvedValue({});
  m.update.mockResolvedValue({});
  m.finish.mockImplementation(async({commit})=>{
    if(commit){if(commitFails)throw Error("ambiguous commit");committed=true;return {status:"committed"};}
    return {status:"rolledback"};
  });
});
describe("verified consent withdrawal transaction",()=>{
  it("requires explicit verification attestation and a manager",async()=>{
    expect(withdrawInput.safeParse({requestId:"request",method:"verified_email_control",attested:false}).success).toBe(false);
    m.session.mockResolvedValue({status:"authenticated",actor:{...actor,roles:["owner"]}});
    expect(await withdrawConsent("request","verified_email_control")).toBe("denied");
    expect(m.start).not.toHaveBeenCalled();
  });
  it("rejects mismatched subject email or scope without writes",async()=>{
    subject.email="different@example.invalid";
    expect(await withdrawConsent("request","verified_email_control")).toBe("unmatched");
    subject.email=request.email;subject.teamId="other";
    expect(await withdrawConsent("request","verified_email_control")).toBe("unmatched");
    expect(m.create).not.toHaveBeenCalled();
    expect(m.finish).toHaveBeenCalledWith({transactionId:"txn",rollback:true});
  });
  it("appends withdrawal, closes inquiry and records audit in one private transaction",async()=>{
    expect(await withdrawConsent("request","verified_offline_contact")).toBe("withdrawn");
    expect(m.create).toHaveBeenCalledTimes(2);
    expect(m.create.mock.calls[0][0]).toMatchObject({tableId:"consent_records",transactionId:"txn",permissions:[],data:{status:"withdrawn",eventOf:"grant",recordedBy:"manager",verificationRef:"request",reasonCode:"verified_offline_contact"}});
    expect(m.create.mock.calls[1][0]).toMatchObject({tableId:"audit_logs",transactionId:"txn",data:{action:"consent.withdraw",resourceId:"grant"}});
    expect(m.update).toHaveBeenCalledTimes(2);
    expect(m.update).toHaveBeenCalledWith({databaseId:"db",tableId:"professionals",rowId:"candidate",data:{revision:2},permissions:[],transactionId:"txn"});
    expect(m.update).toHaveBeenCalledWith({databaseId:"db",tableId:"contact_inquiries",rowId:"request",data:{status:"closed"},permissions:[],transactionId:"txn"});
  });
  it("does not report withdrawal on unconfirmed commit",async()=>{
    commitFails=true;
    expect(await withdrawConsent("request","verified_email_control")).toBe("unconfirmed");
  });
});
