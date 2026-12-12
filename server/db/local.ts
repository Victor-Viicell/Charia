import { connect, type Database } from "@tursodatabase/database";

/**
 * Embedded Turso database for local development and the Tauri desktop app.
 *
 * This driver is an in-process native module, so it cannot run on Vercel;
 * keep it separate from the serverless client in `./client.ts`. To sync a
 * local file with Turso Cloud (offline-first), pair it with
 * `@tursodatabase/sync`.
 */

let connection: Promise<Database> | undefined;

export function getLocalDb(): Promise<Database> {
  connection ??= connect(
    process.env.TURSO_DATABASE_PATH ?? "./charia.dev.db",
  );
  return connection;
}
