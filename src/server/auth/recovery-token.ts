import { createCipheriv,createDecipheriv,createHmac,randomBytes } from "node:crypto";
const key=(secret:string)=>createHmac("sha256",secret).update("aec-guild-recovery-envelope-v1").digest();
const id=/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/;

/** Fixed-size authenticated encryption: a recovery cookie never reveals the
 * provider token's presence, format, or length. No account identity is stored. */
export function sealRecoveryToken(tokenId:string,secret:string,now=Date.now()){
  if(!id.test(tokenId))throw new Error("Invalid recovery token");
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(secret),iv);
  const plaintext=tokenId.padEnd(36," ")+String(now+900000).padStart(13,"0");
  const ciphertext=Buffer.concat([cipher.update(plaintext,"utf8"),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString("base64url");
}
export function openRecoveryToken(value:string,secret:string,now=Date.now()):string|null{
  try{
    if(!/^[A-Za-z0-9_-]{103}$/.test(value))return null;
    const bytes=Buffer.from(value,"base64url");
    if(bytes.length!==77)return null;
    const decipher=createDecipheriv("aes-256-gcm",key(secret),bytes.subarray(0,12));
    decipher.setAuthTag(bytes.subarray(12,28));
    const plaintext=Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString("utf8");
    const tokenId=plaintext.slice(0,36).trimEnd(),expiry=Number(plaintext.slice(36));
    return id.test(tokenId)&&Number.isSafeInteger(expiry)&&expiry>now&&expiry<=now+900000?tokenId:null;
  }catch{return null;}
}
