import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import type {EvidenceDocument} from "./rows";
export const MAX_PDF=3*1024*1024;
export const sha256=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
// Preflight only. A parser + malware scanner must separately approve the exact bytes.
export function plausiblePdf(bytes:Uint8Array){
  if(bytes.length<20||bytes.length>MAX_PDF)return false;
  const b=Buffer.from(bytes),head=b.subarray(0,9).toString("ascii"),tail=b.subarray(Math.max(0,b.length-1024)).toString("latin1");
  return /^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/.test(head)&&/%%EOF[\t\r\n ]*$/.test(tail);
}
export function scanDigest(row:EvidenceDocument,secret:string){
  return createHmac("sha256",secret).update(JSON.stringify([row.$id,row.teamId,row.checkId,row.bucketId,row.fileId,row.sha256,row.sizeBytes,row.scanStatus,row.scanAt?new Date(row.scanAt).toISOString():null])).digest("hex");
}
export function isClean(row:EvidenceDocument,secret:string){
  if(row.scanStatus!=="clean"||row.deletedAt||!row.scanAt||!row.scanAttestation||!Number.isFinite(Date.parse(row.uploadedAt))||!Number.isFinite(Date.parse(row.scanAt))||Date.parse(row.scanAt)<Date.parse(row.uploadedAt)||Date.parse(row.scanAt)>Date.now())return false;
  const actual=Buffer.from(row.scanAttestation,"hex"),expected=Buffer.from(scanDigest(row,secret),"hex");
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
