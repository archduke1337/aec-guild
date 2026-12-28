import assert from "node:assert/strict";
import { Client,Account,TablesDB,Teams,Query } from "node-appwrite";

// Dedicated synthetic account in an isolated test project only. No production credentials.
const env=process.env;
const required=["APPWRITE_ENDPOINT","APPWRITE_PROJECT_ID","APPWRITE_DATABASE_ID","APPWRITE_AUTH_API_KEY","APPWRITE_RUNTIME_API_KEY","APPWRITE_STAFF_TEAM_ID","APPWRITE_TEST_PROJECT_ID","APPWRITE_TEST_STAFF_EMAIL","APPWRITE_TEST_STAFF_PASSWORD"];
if(required.some(key=>!env[key])||env.APPWRITE_TEST_PROJECT_ID!==env.APPWRITE_PROJECT_ID||env.APPWRITE_AUTH_API_KEY===env.APPWRITE_RUNTIME_API_KEY){
  console.error("Integration smoke refused: configure explicitly isolated test project and synthetic staff credentials.");
  process.exit(1);
}
const base=()=>new Client().setEndpoint(env.APPWRITE_ENDPOINT).setProject(env.APPWRITE_PROJECT_ID);
let account;
try {
  const runtime=new TablesDB(base().setKey(env.APPWRITE_RUNTIME_API_KEY));
  const session=await new Account(base().setKey(env.APPWRITE_AUTH_API_KEY)).createEmailPasswordSession({email:env.APPWRITE_TEST_STAFF_EMAIL,password:env.APPWRITE_TEST_STAFF_PASSWORD,duration:300});
  assert.ok(session.secret,"SSR secret must be issued");
  const sessionClient=base().setSession(session.secret);
  account=new Account(sessionClient);
  const user=await account.get();
  assert.ok(user.status&&user.emailVerification);
  const membership=await new Teams(sessionClient).listMemberships({teamId:env.APPWRITE_STAFF_TEAM_ID,queries:[Query.equal("userId",user.$id),Query.limit(2)]});
  assert.equal(membership.memberships.filter(m=>m.teamId===env.APPWRITE_STAFF_TEAM_ID&&m.userId===user.$id&&m.confirm).length,1);
  const profile=await runtime.getRow({databaseId:env.APPWRITE_DATABASE_ID,tableId:"staff_profiles",rowId:user.$id});
  assert.equal(profile.active,true);
  assert.equal(profile.teamId,env.APPWRITE_STAFF_TEAM_ID);
  assert.equal(profile.authUserId,user.$id);
  // An ordinary authenticated SDK must never bypass the Next.js ABAC boundary.
  const ordinary=new TablesDB(sessionClient);
  for(const tableId of ["staff_profiles","employer_leads","audit_logs","professionals","rate_limit_buckets","organizations","employer_contacts","hiring_requirements","candidate_submissions","recruitment_events","profile_shares","interviews","follow_ups"]) {
    await assert.rejects(ordinary.listRows({databaseId:env.APPWRITE_DATABASE_ID,tableId,queries:[Query.limit(1)]}),error=>[401,403,404].includes(error?.code));
  }
  await account.deleteSession({sessionId:"current"});
  await assert.rejects(account.get(),error=>[401,403].includes(error?.code));
  account=undefined;
  console.log("PASS: real session secret, verified account, confirmed membership, private runtime profile, direct SDK denial, revocation.");
} catch(error) {
  console.error("Integration smoke FAILED (safe status):",error?.code??error?.name??"unknown");
  process.exitCode=1;
} finally {
  if(account)try{await account.deleteSession({sessionId:"current"});}catch{console.error("Test session revocation not confirmed; revoke synthetic session in Console.");process.exitCode=1;}
}
