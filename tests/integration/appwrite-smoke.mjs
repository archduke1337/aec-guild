import assert from "node:assert/strict";
import {manifest} from "../../scripts/appwrite-schema.mjs";
import { Client,Account,TablesDB,Teams,Storage,Query } from "node-appwrite";

// Dedicated synthetic account in an isolated test project only. No production credentials.
const env=process.env;
const required=["APPWRITE_ENDPOINT","APPWRITE_PROJECT_ID","APPWRITE_DATABASE_ID","APPWRITE_AUTH_API_KEY","APPWRITE_RUNTIME_API_KEY","APPWRITE_STAFF_TEAM_ID","APPWRITE_TEST_PROJECT_ID","APPWRITE_TEST_STAFF_EMAIL","APPWRITE_TEST_STAFF_PASSWORD"];
if(required.some(key=>!env[key])||env.APPWRITE_TEST_PROJECT_ID!==env.APPWRITE_PROJECT_ID||env.APPWRITE_AUTH_API_KEY===env.APPWRITE_RUNTIME_API_KEY){
  console.error("Integration smoke refused: configure explicitly isolated test project and synthetic staff credentials.");
  process.exit(1);
}
const endpoint=new URL(env.APPWRITE_ENDPOINT);
if(endpoint.protocol!=="https:"||!endpoint.pathname.replace(/\/$/,"").endsWith("/v1")||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)throw Error("Invalid Appwrite endpoint");
const base=()=>new Client().setEndpoint(endpoint.href.replace(/\/$/,"")).setProject(env.APPWRITE_PROJECT_ID);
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
  const anonymous=new TablesDB(base());
  const denied=error=>[401,403,404].includes(error?.code);
  for(const {id:tableId} of manifest.tables) {
    for(const sdk of [ordinary,anonymous]){
      await assert.rejects(sdk.listRows({databaseId:env.APPWRITE_DATABASE_ID,tableId,queries:[Query.limit(1)]}),denied);
    }
  }
  for(const sdk of [ordinary,anonymous])await assert.rejects(sdk.getRow({databaseId:env.APPWRITE_DATABASE_ID,tableId:"staff_profiles",rowId:user.$id}),denied);
  if(env.APPWRITE_VERIFICATION_BUCKET_ID){
    assert.ok(env.APPWRITE_EVIDENCE_FILES_API_KEY,"Dedicated evidence key required");
    const bucketId=env.APPWRITE_VERIFICATION_BUCKET_ID;
    const bucket=await new Storage(base().setKey(env.APPWRITE_EVIDENCE_FILES_API_KEY)).getBucket({bucketId});
    assert.equal(bucket.enabled,true);assert.equal(bucket.fileSecurity,true);
    assert.deepEqual(bucket.$permissions,[]);assert.deepEqual(bucket.allowedFileExtensions,["pdf"]);
    assert.ok(bucket.maximumFileSize>0&&bucket.maximumFileSize<=3145728);
    for(const sdk of [new Storage(sessionClient),new Storage(base())])await assert.rejects(sdk.listFiles({bucketId,queries:[Query.limit(1)]}),denied);
  }
  await account.deleteSession({sessionId:"current"});
  await assert.rejects(account.get(),error=>[401,403].includes(error?.code));
  account=undefined;
  console.log("PASS: real session secret, verified account, confirmed membership, all manifest table read denials, optional private bucket denial, revocation.");
} catch(error) {
  console.error("Integration smoke FAILED (safe status):",error?.code??error?.name??"unknown");
  process.exitCode=1;
} finally {
  if(account)try{await account.deleteSession({sessionId:"current"});}catch{console.error("Test session revocation not confirmed; revoke synthetic session in Console.");process.exitCode=1;}
}
