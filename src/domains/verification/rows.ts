import {z} from "zod";
import {appwriteId as id} from "@/domains/identity/staff";
import {checkTypes,methods,states} from "./contracts";
const dt=z.iso.datetime({offset:true}),revision=z.number().int().min(1).max(2147483647),digest=z.string().regex(/^[a-f0-9]{64}$/);
export const checkRow=z.object({$id:id,teamId:id,professionalId:id,assignedVerifierId:id,assignedBy:id,type:z.enum(checkTypes),status:z.enum(states),revision,consentRecordId:id,consentRef:id,policyVersion:z.string().min(1).max(64),createdAt:dt,expiresAt:dt,startedAt:dt.nullish(),method:z.enum(methods).nullish(),evidenceRef:id.nullish(),evidenceDocumentId:id.nullish(),reviewerId:id.nullish(),completedAt:dt.nullish(),outcomeReason:z.string().max(240).nullish(),revokedAt:dt.nullish(),revocationRef:id.nullish()});
export const documentRow=z.object({$id:id,teamId:id,ownerType:z.literal("verification_check"),ownerId:id,checkId:id,bucketId:id,fileId:id,classification:z.literal("restricted_verification"),originalName:z.literal("evidence.pdf"),mime:z.literal("application/pdf"),sizeBytes:z.number().int().min(1).max(3145728),sha256:digest,scanStatus:z.enum(["pending_upload","quarantined","clean","rejected"]),uploadedAt:dt,uploadedBy:id,revision,deletedAt:dt.nullish(),scanAt:dt.nullish(),scanAttestation:digest.nullish()});
export type VerificationCheck=z.infer<typeof checkRow>;
export type EvidenceDocument=z.infer<typeof documentRow>;
export function effectiveStatus(row:VerificationCheck,now:number){return ["pending","reviewing","verified"].includes(row.status)&&Date.parse(row.expiresAt)<=now?"expired":row.status;}
