import {createHmac} from "node:crypto";
const blocked=new Set(["/JavaScript","/JS","/OpenAction","/AA","/Launch","/EmbeddedFile","/EmbeddedFiles","/RichMedia","/XFA","/AcroForm","/URI","/SubmitForm","/GoToR","/Movie","/Sound","/3D","/Rendition"]);
export function inspectPdfJson(value){
  // qpdf parsed object graph; intentionally reject interactive/embedded content.
  if(!value||typeof value!=="object"||value.version!==2||!Array.isArray(value.qpdf)||value.qpdf.length!==2||value.qpdf[0]?.jsonversion!==2||!value.qpdf[1]?.trailer||value.encrypt?.encrypted!==false)return false;
  let count=0;const stack=[value.qpdf];
  while(stack.length){
    if(++count>100000)return false;
    const current=stack.pop();
    if(typeof current==="string"&&blocked.has(current))return false;
    if(current&&typeof current==="object")for(const [key,child] of Object.entries(current)){if(blocked.has(key))return false;stack.push(child);}
  }
  return true;
}
export function scanOutcome({parseExit,graphExit,graph,malwareExit}){
  // Fail closed; an unavailable tool or unexpected output never marks a file clean.
  if(malwareExit===1||parseExit===2||parseExit===3)return "rejected";
  if(parseExit!==0||graphExit!==0||malwareExit!==0)return "quarantined";
  if(!graph||typeof graph!=="object"||graph.version!==2||!Array.isArray(graph.qpdf)||graph.qpdf.length!==2||graph.qpdf[0]?.jsonversion!==2||!graph.qpdf[1]?.trailer||typeof graph.encrypt?.encrypted!=="boolean")return "quarantined";
  return inspectPdfJson(graph)?"clean":"rejected";
}
export function scanDigest(row,secret){
  return createHmac("sha256",secret).update(JSON.stringify([row.$id,row.teamId,row.checkId,row.bucketId,row.fileId,row.sha256,row.sizeBytes,row.scanStatus,row.scanAt?new Date(row.scanAt).toISOString():null])).digest("hex");
}
