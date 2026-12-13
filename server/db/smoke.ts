import { getDb } from "./client.js";

// Read-only check so running this never mutates the cloud database.
const row = await getDb().get("select 1 as ok");

if (row?.ok !== 1) {
  console.error("Unexpected Turso response:", row);
  process.exit(1);
}

console.log("Turso Cloud connection OK");
