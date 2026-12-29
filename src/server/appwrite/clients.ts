import "server-only";
import { Account, Client, Storage, TablesDB, Teams, Users } from "node-appwrite";
import { appwritePublicConfig, readRuntimeConfig, normalizeAppwriteEnv } from "@/config/appwrite-env";

export function createSessionClient(sessionSecret: string) {
  if (!sessionSecret || sessionSecret.trim() !== sessionSecret) throw new Error("Invalid session");
  const parsed = appwritePublicConfig.safeParse(normalizeAppwriteEnv(process.env));
  if (!parsed.success) throw new Error("Appwrite session configuration is incomplete");
  const client = new Client().setEndpoint(parsed.data.APPWRITE_ENDPOINT).setProject(parsed.data.APPWRITE_PROJECT_ID).setSession(sessionSecret);
  return { account: new Account(client), teams: new Teams(client), tables: new TablesDB(client), storage: new Storage(client) };
}

/** Privileged client; callers must authorize using trusted session and resource facts first. */
export function createRuntimeClient() {
  const config = readRuntimeConfig(process.env);
  const client = new Client().setEndpoint(config.APPWRITE_ENDPOINT).setProject(config.APPWRITE_PROJECT_ID).setKey(config.APPWRITE_RUNTIME_API_KEY);
  return { tables: new TablesDB(client), storage: new Storage(client), users: new Users(client), teams: new Teams(client), databaseId: config.APPWRITE_DATABASE_ID };
}

/** Server-only session creation client; supports explicit single-key deployment. */
export function createAuthClient(config: NonNullable<ReturnType<typeof import("@/config/appwrite-env").getAuthConfig>>) {
  const client = new Client().setEndpoint(config.APPWRITE_ENDPOINT).setProject(config.APPWRITE_PROJECT_ID).setKey(config.APPWRITE_AUTH_API_KEY);
  return new Account(client);
}
