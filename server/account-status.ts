import { eq } from "drizzle-orm";

import { db } from "./db/drizzle.js";
import { user } from "./db/schema.js";
import { json } from "./http.js";

/** Returns a 403 response when the account has been banned by staff. */
export async function bannedGate(userId: string): Promise<Response | null> {
  const [row] = await db
    .select({ banned: user.banned })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (row?.banned) {
    return json(
      { error: "This account has been banned by staff.", code: "banned" },
      403,
    );
  }
  return null;
}
