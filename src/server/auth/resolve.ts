import "server-only";
import { Query } from "node-appwrite";
import { createRuntimeClient, createSessionClient } from "@/server/appwrite/clients";
import { providerSessionExpiry } from "./cookie";
import { getAuthConfig } from "@/config/appwrite-env";
import { establishIdentity, type StaffIdentity } from "@/domains/identity/staff";

export function providerCode(error: unknown): number | undefined {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "number") return error.code;
}
export class MfaRequired extends Error {}
const mfaRequired = (error:unknown) => !!error && typeof error==="object" && "type" in error && error.type==="user_more_factors_required";
const accessDenied = (error: unknown) => [401,403,404].includes(providerCode(error) ?? 0);

/** Always use a fresh Appwrite session client. No API key may impersonate the user. */
export async function resolveStaff(secret: string, teamId: string): Promise<StaffIdentity | null> {
  const {account, teams} = createSessionClient(secret);
  try {
    const user = await account.get();
    if (!user.status) return null;
    const session=await account.getSession({sessionId:"current"});
    if(session.userId!==user.$id||!providerSessionExpiry(session))return null;
    if(getAuthConfig(process.env)?.APPWRITE_REQUIRE_MFA==="true"){
      // Do not infer MFA from a client flag or account enrollment alone.
      if(!session.factors?.some(factor=>["totp","recoverycode","recoveryCode"].includes(factor)) || !Number.isFinite(Date.parse(session.mfaUpdatedAt))||Date.parse(session.mfaUpdatedAt)<Date.parse(session.$createdAt)||Date.parse(session.mfaUpdatedAt)>Date.now())return null;
    }
    const memberships = await teams.listMemberships({teamId, queries:[Query.equal("userId",user.$id), Query.limit(2)],total:true});
    if (memberships.total!==memberships.memberships.length||memberships.memberships.length!==1||!memberships.memberships.some(member => member.userId === user.$id && member.teamId === teamId && member.confirm)) return null;
    const {tables,databaseId} = createRuntimeClient();
    // The auth UID is also the row ID. No lookup based on unverified email.
    let profile;
    try { profile = await tables.getRow({databaseId,tableId:"staff_profiles",rowId:user.$id}); }
    catch (error) { if (providerCode(error) === 404) return null; throw error; }
    if(Array.isArray(profile.$permissions)&&profile.$permissions.length)return null;
    return establishIdentity(user,memberships.memberships,profile,teamId);
  } catch (error) {
    if (mfaRequired(error)) throw new MfaRequired();
    if (accessDenied(error)) return null;
    throw error;
  }
}

/** Revoke only the current Appwrite session. */
export async function revokeSession(secret: string) {
  try { await createSessionClient(secret).account.deleteSession({sessionId:"current"}); }
  catch (error) { if (mfaRequired(error) || ![401,404].includes(providerCode(error)??0)) throw error; }
}
