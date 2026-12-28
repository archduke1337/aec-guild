import { Teams, Users, Query } from "node-appwrite";
import { provisionClient, find } from "./appwrite-schema.mjs";

const roles=["owner","manager","recruiter","verifier","publisher","finance"];
const args=process.argv.slice(2);
const value=name=>args.find(arg=>arg.startsWith(name+"="))?.slice(name.length+1);
const execute=args.includes("--apply");
const uid=value("--user");
const disable=args.includes("--disable");
try {
  if (!uid || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,35}$/.test(uid)) throw new Error("Pass --user=<existing Appwrite user ID>");
  if (!process.env.APPWRITE_STAFF_TEAM_ID) throw new Error("Missing staff team ID");
  const teamId=process.env.APPWRITE_STAFF_TEAM_ID;
  if(execute && value("--confirm-project")!==process.env.APPWRITE_PROJECT_ID) throw new Error("Apply requires --confirm-project=<exact project ID>");
  const {client,tables,databaseId}=provisionClient(process.env);
  const tableId="staff_profiles";
  const old=await find(()=>tables.getRow({databaseId,tableId,rowId:uid}));
  if (old && (old.teamId!==teamId || old.authUserId!==uid || old.$id!==uid || old.$permissions.length)) throw new Error("Existing profile scope/permissions mismatch");
  if(disable) {
    if(!old) throw new Error("No staff profile exists");
    if(execute) await tables.updateRow({databaseId,tableId,rowId:uid,data:{active:false},permissions:[]});
    console.log(execute?"Profile disabled. Remove Team membership and revoke Auth sessions in Console.":"Would disable profile. No writes.");
  } else {
    // Existing account and confirmed membership must be established by the authorized Console operator.
    const user=await new Users(client).get({userId:uid});
    const memberships=await new Teams(client).listMemberships({teamId,queries:[Query.equal("userId",uid),Query.limit(2)]});
    const confirmed=memberships.memberships.filter(m=>m.userId===uid&&m.teamId===teamId&&m.confirm);
    if(!user.status||!user.emailVerification||confirmed.length!==1||!confirmed[0].roles.some(role=>roles.includes(role))) throw new Error("Staff must be enabled, email-verified, confirmed and have an approved Team role");
    const displayName=(value("--name")??user.name??"").trim();
    if(!displayName||displayName.length>120)throw new Error("Provide a valid display name using --name=<display name>");
    const data={authUserId:uid,teamId,displayName,active:true,timezone:"Asia/Kolkata"};
    if(execute) {
      if(old) await tables.updateRow({databaseId,tableId,rowId:uid,data,permissions:[]});
      else await tables.createRow({databaseId,tableId,rowId:uid,data,permissions:[]});
    }
    console.log(execute?"Staff profile synchronized. Team roles remain authoritative.":"Verified staff eligible for profile sync. No writes.");
  }
} catch(error) {console.error("Staff sync stopped:",error?.code?"Provider status "+error.code:error instanceof Error?error.message:"Unexpected error");process.exitCode=1;}
