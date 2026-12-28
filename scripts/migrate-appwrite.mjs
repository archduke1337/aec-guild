import {manifest, migrate, provisionClient, validateManifest} from "./appwrite-schema.mjs";

try {
  validateManifest(manifest);
  if (process.argv.includes("--plan")) {
    console.log("Schema v"+manifest.version+" (offline plan):");
    for (const table of manifest.tables) console.log(table.id, table.columns.length+" columns,", table.indexes.length+" indexes, server-only");
  } else {
    const apply=process.argv.includes("--apply");
    if (apply && !process.argv.includes("--confirm-project="+process.env.APPWRITE_PROJECT_ID)) throw new Error("Apply requires --confirm-project=<exact Appwrite project ID>");
    const config=provisionClient(process.env);
    console.log(JSON.stringify(await migrate(config,{apply})));
    if (!apply) console.log("Read-only check; no changes applied.");
  }
} catch (error) {
  // Don't print provider response bodies, request config or credentials.
  console.error("Migration stopped. Review environment, permissions and schema drift.", error?.code ? "Provider status "+error.code : error instanceof Error ? error.message : "");
  process.exitCode=1;
}
