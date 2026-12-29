import {describe,it,expect,vi} from "vitest";
import {randomUUID} from "node:crypto";
import type {StaffIdentity} from "@/domains/identity/staff";
import type {Storage} from "node-appwrite";
vi.mock("server-only",()=>({}));
vi.mock("@/server/auth/session",()=>({currentStaff:vi.fn()}));
import {fixture,manager,recruiter,now,date} from "../helpers/recruitment-fixture";
import {commandSchema,validMethod} from "@/domains/verification/contracts";
import {executeVerification} from "@/server/verification/commands";
import {VerificationData,checkIdFor,documentIdFor,consentIdFor} from "@/server/verification/data";
import {checkRow,documentRow,effectiveStatus} from "@/domains/verification/rows";
import {plausiblePdf,MAX_PDF,sha256,scanDigest,isClean} from "@/domains/verification/evidence";
import {boundedPdf,downloadEvidence,uploadEvidence,type EvidenceContext} from "@/server/verification/files";
import {scanOutcome,scanDigest as workerDigest} from "../../scripts/evidence-scan-policy.mjs";
import {type VerificationConfig,type EvidenceConfig} from "@/config/verification-env";
import {stableRowId} from "@/domains/intake/plan";
const cfg={AEC_VERIFICATION_ENABLED:"true",AEC_VERIFICATION_STAGING_VERIFIED:"true",AEC_VERIFICATION_CONSENT_APPROVED:"true",AEC_VERIFICATION_POLICY_VERSION:"test-v1",AEC_VERIFICATION_HMAC_SECRET:"synthetic-verification-secret".repeat(3),teamId:"team",APP_BASE_URL:"https://guild.example.invalid"} satisfies VerificationConfig;
const fileCfg={...cfg,AEC_EVIDENCE_UPLOADS_ENABLED:"true",AEC_EVIDENCE_SCANNER_VERIFIED:"true",APPWRITE_VERIFICATION_BUCKET_ID:"evidence",APPWRITE_EVIDENCE_FILES_API_KEY:"synthetic-file-key",AEC_EVIDENCE_SCAN_SECRET:"synthetic-scan-secret".repeat(3),endpoint:"https://example.invalid/v1",projectId:"test"} satisfies EvidenceConfig;
const verifier:StaffIdentity={...manager,userId:"verifier",roles:["verifier"]},other={...verifier,userId:"other"};
const expiry=now+86400000,validPdf=Buffer.from("%PDF-1.7\nsynthetic preflight content\n%%EOF\n");
function setup(){
  const f=fixture(),op=randomUUID(),id=checkIdFor("team",op);
  f.set("staff_profiles","verifier",{teamId:"team",authUserId:"verifier",displayName:"Synthetic Verifier",active:true,timezone:"Asia/Kolkata"});
  const create={action:"create_check",id:"candidate",revision:1,op,type:"education",assignee:"verifier",consentRef:"synthetic-consent",expiresAt:new Date(expiry).toISOString(),attested:true};
  const exec=(c:Record<string,unknown>,actor=manager,time=now,evidence:EvidenceConfig|null=null,eligible=["verifier"])=>executeVerification(f.db,actor,cfg,commandSchema.parse({op:randomUUID(),...c}),eligible,time,evidence);
  const begin=async()=>{expect(await exec(create)).toEqual({kind:"saved"});expect(await exec({action:"start_check",id,revision:1},verifier)).toEqual({kind:"saved"});};
  const complete={action:"complete_check",id,revision:2,target:"verified",method:"issuer_confirmation",evidenceRef:"synthetic-evidence",reason:"Issuer confirmed qualification",attested:true};
  const row=()=>checkRow.parse(f.get("verification_checks",id));
  const doc=()=>documentRow.parse(f.get("documents",documentIdFor(id)));
  const setClean=()=>{const r={...doc(),scanStatus:"clean" as const,scanAt:date};f.set("documents",r.$id,{...r,scanAttestation:scanDigest(r,fileCfg.AEC_EVIDENCE_SCAN_SECRET)});};
  const bytes=new Map<string,Buffer>();
  const storage={
    getBucket:vi.fn(async()=>({$id:"evidence",enabled:true,fileSecurity:true,$permissions:[] as string[],maximumFileSize:MAX_PDF,allowedFileExtensions:["pdf"]})),
    createFile:vi.fn(async({fileId,file}:{fileId:string;file:File})=>{if(bytes.has(fileId))throw {code:409};bytes.set(fileId,Buffer.from(await file.arrayBuffer()));return {};}),
    getFile:vi.fn(async({fileId}:{fileId:string})=>{const b=bytes.get(fileId);if(!b)throw {code:404};return {$id:fileId,bucketId:"evidence",sizeOriginal:b.length,name:"evidence.pdf",$permissions:[],chunksUploaded:1,chunksTotal:1};}),
    getFileDownload:vi.fn(async({fileId}:{fileId:string})=>{const b=bytes.get(fileId);if(!b)throw {code:404};return Uint8Array.from(b).buffer;})
  };
  const context=(actor:StaffIdentity=verifier):EvidenceContext=>({actor,db:f.db,config:fileCfg,storage:storage as unknown as Storage});
  return {...f,id,create,exec,begin,complete,row,doc,setClean,storage,bytes,context};
}
describe("Verification lifecycle and evidence",()=>{
  it("requires strict inputs and type-specific independent evidence",()=>{
    expect(commandSchema.safeParse({...setup().create,teamId:"other"}).success).toBe(false);
    expect(commandSchema.safeParse({...setup().create,attested:false}).success).toBe(false);
    expect(validMethod("education","unable_to_verify","verified")).toBe(false);
    expect(validMethod("employment","issuer_confirmation","verified")).toBe(false);
    expect(validMethod("skills","approved_assessment","verified")).toBe(true);
  });
  it("manager assigns a distinct active confirmed verifier and scoped consent atomically",async()=>{
    const f=setup();
    expect(await f.exec(f.create,recruiter)).toEqual({kind:"denied"});
    expect(await f.exec(f.create,manager,now,null,[])).toEqual({kind:"denied"});
    expect(await f.exec({...f.create,assignee:"manager"},manager,now,null,["manager"])).toEqual({kind:"denied"});
    expect(await f.exec(f.create)).toEqual({kind:"saved"});
    expect(await f.exec(f.create)).toEqual({kind:"replayed"});
    expect(f.row()).toMatchObject({type:"education",status:"pending",assignedVerifierId:"verifier",assignedBy:"manager"});
    expect(f.get("consent_records",consentIdFor(f.id))).toMatchObject({purpose:"verification_processing",scopeRef:f.id,status:"granted"});
    expect(await f.exec({...f.create,op:randomUUID(),revision:2})).toEqual({kind:"conflict"});
  });
  it("rejects cross-team, wrong verifier, manager outcome and premature completion; records precise result",async()=>{
    const f=setup();await f.begin();
    expect(await f.exec(f.complete,other)).toEqual({kind:"denied"});
    expect(await f.exec(f.complete,manager)).toEqual({kind:"blocked"});
    expect(await f.exec(f.complete,{...verifier,teamId:"other"})).toEqual({kind:"denied"});
    expect(await f.exec({...f.complete,method:"unable_to_verify"},verifier)).toEqual({kind:"invalid"});
    expect(await f.exec(f.complete,verifier)).toEqual({kind:"saved"});
    expect(f.row()).toMatchObject({status:"verified",method:"issuer_confirmation",reviewerId:"verifier",evidenceRef:"synthetic-evidence"});
    expect(effectiveStatus(f.row(),expiry)).toBe("expired");
    expect(await f.exec({...f.complete,revision:3},verifier)).toEqual({kind:"invalid"});
  });
  it("requires active general and independent scoped consent, denies on expiry",async()=>{
    const f=setup();await f.begin();
    expect(await f.exec(f.complete,verifier,expiry)).toEqual({kind:"blocked"});
    f.set("consent_records","global-withdrawal",{...f.get("consent_records","grant-candidate"),$id:"global-withdrawal",eventOf:"grant-candidate",status:"withdrawn",withdrawnAt:date});
    expect(await f.exec(f.complete,verifier)).toEqual({kind:"blocked"});
    expect(await f.exec({action:"withdraw_check_consent",id:f.id,revision:2,reference:"verified-request",attested:true})).toEqual({kind:"saved"});
    expect(f.row().status).toBe("revoked");expect(await new VerificationData(f.db,verifier).scopedGrant(f.row())).toBeNull();
  });
  it("records scoped withdrawal even after completed/revoked outcome; new check not overwritten",async()=>{
    const f=setup();await f.begin();expect(await f.exec(f.complete,verifier)).toEqual({kind:"saved"});
    expect(await f.exec({action:"revoke_check",id:f.id,revision:3,reference:"correction",reason:"Issuer correction",attested:true})).toEqual({kind:"saved"});
    expect(await f.exec({action:"withdraw_check_consent",id:f.id,revision:4,reference:"verified-request",attested:true})).toEqual({kind:"saved"});
    expect(f.row()).toMatchObject({status:"revoked",completedAt:date,method:"issuer_confirmation"});
    expect(f.get("consent_records",stableRowId("withdrawal:"+consentIdFor(f.id)))).toMatchObject({status:"withdrawn",eventOf:consentIdFor(f.id)});
  });
  it("rolls back when audit create fails; replay reconciles",async()=>{
    const f=setup();f.state.failOn="audit_logs";
    expect(await f.exec(f.create)).toEqual({kind:"unconfirmed"});expect(f.get("verification_checks",f.id)).toBeUndefined();expect(f.get("consent_records",consentIdFor(f.id))).toBeUndefined();
    f.state.failOn="";f.state.ambiguous=true;expect(await f.exec(f.create)).toEqual({kind:"replayed"});
  });
  it("preflight bounds actual bytes and never treats PDF headers as scanner approval",async()=>{
    expect(plausiblePdf(validPdf)).toBe(true);
    expect(plausiblePdf(Buffer.from("not a pdf"))).toBe(false);
    expect((await boundedPdf(new Request("https://example.invalid",{method:"POST",headers:{"content-type":"application/pdf"},body:Buffer.alloc(MAX_PDF+1)}))).kind).toBe("too_large");
    expect((await boundedPdf(new Request("https://example.invalid",{method:"POST",headers:{"content-type":"text/plain"},body:validPdf}))).kind).toBe("invalid");
    expect((await boundedPdf(new Request("https://example.invalid",{method:"POST",headers:{"content-type":"application/pdf"},body:validPdf}))).kind).toBe("ok");
  });
  it("reservations are private, retries same bytes, no download or completion until scanner attestation",async()=>{
    const f=setup();await f.begin();
    await expect(uploadEvidence(f.context(other),f.id,validPdf,()=>now)).rejects.toThrow();expect(f.storage.createFile).not.toHaveBeenCalled();
    expect(await uploadEvidence(f.context(),f.id,validPdf,()=>now)).toEqual({kind:"saved"});expect(f.doc()).toMatchObject({scanStatus:"quarantined",sha256:sha256(validPdf),originalName:"evidence.pdf"});
    expect(await uploadEvidence(f.context(),f.id,validPdf,()=>now)).toEqual({kind:"replayed"});expect(f.storage.createFile).toHaveBeenCalledTimes(1);
    await expect(uploadEvidence(f.context(),f.id,Buffer.from("%PDF-1.7\nchanged content\n%%EOF\n"),()=>now)).rejects.toThrow();
    await expect(downloadEvidence(f.context(),f.id,()=>now)).rejects.toThrow();
    expect(await f.exec({...f.complete,revision:f.row().revision},verifier,now,fileCfg)).toEqual({kind:"blocked"});
    f.setClean();expect(isClean(f.doc(),fileCfg.AEC_EVIDENCE_SCAN_SECRET)).toBe(true);
    const beforeUpload={...f.doc(),scanAt:new Date(now-1000).toISOString()};
    expect(isClean({...beforeUpload,scanAttestation:scanDigest(beforeUpload,fileCfg.AEC_EVIDENCE_SCAN_SECRET)},fileCfg.AEC_EVIDENCE_SCAN_SECRET)).toBe(false);
    await expect(downloadEvidence(f.context(manager),f.id,()=>now)).rejects.toThrow();
    expect(await downloadEvidence(f.context(),f.id,()=>now)).toEqual(validPdf);
    expect(await f.exec({...f.complete,revision:f.row().revision},verifier,now,fileCfg)).toEqual({kind:"saved"});
    f.bytes.set(f.doc().fileId,Buffer.from("tampered"));await expect(downloadEvidence(f.context(),f.id,()=>now)).rejects.toThrow();
  });
  it("storage failure leaves only pending reservation; exact retry resumes; unsafe bucket blocked",async()=>{
    const f=setup();await f.begin();f.storage.createFile.mockRejectedValueOnce(Error("synthetic failure"));
    await expect(uploadEvidence(f.context(),f.id,validPdf,()=>now)).rejects.toThrow();expect(f.doc().scanStatus).toBe("pending_upload");
    expect(await uploadEvidence(f.context(),f.id,validPdf,()=>now)).toEqual({kind:"saved"});
    f.storage.getBucket.mockResolvedValueOnce({$id:"evidence",enabled:true,fileSecurity:true,$permissions:["read(any)"],maximumFileSize:MAX_PDF,allowedFileExtensions:["pdf"]});
    await expect(uploadEvidence(f.context(),f.id,validPdf,()=>now)).rejects.toThrow();
  });
  it("scanner output must be clean, complete, unencrypted, no active content; digest bound to exact bytes",()=>{
    const graph={version:2,encrypt:{encrypted:false},qpdf:[{jsonversion:2},{"obj:1 0 R":{value:{"/Type":"/Catalog"}},trailer:{value:{"/Root":"1 0 R"}}}]};
    const result={parseExit:0,graphExit:0,graph,malwareExit:0};
    expect(scanOutcome(result)).toBe("clean");
    expect(scanOutcome({...result,malwareExit:1})).toBe("rejected");
    expect(scanOutcome({...result,malwareExit:null})).toBe("quarantined");
    expect(scanOutcome({...result,graph:{...graph,encrypt:{encrypted:true}}})).toBe("rejected");
    expect(scanOutcome({...result,graph:{...graph,qpdf:[{jsonversion:2},{"obj:1 0 R":{value:{"/OpenAction":"/JavaScript"}},trailer:{value:{"/Root":"1 0 R"}}}]}})).toBe("rejected");
    const r={...setup().create,$id:"doc",teamId:"team",checkId:"check",bucketId:"evidence",fileId:"doc",sha256:"a".repeat(64),sizeBytes:32,scanStatus:"clean",scanAt:date} as unknown as ReturnType<ReturnType<typeof setup>["doc"]>;
    expect(workerDigest(r,fileCfg.AEC_EVIDENCE_SCAN_SECRET)).toBe(scanDigest(r,fileCfg.AEC_EVIDENCE_SCAN_SECRET));
  });
});
