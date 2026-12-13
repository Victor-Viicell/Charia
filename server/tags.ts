import { getDb } from "./db/client.js";
import { json } from "./http.js";

/** Upper bound on how many tag suggestions the client receives. */
const TAG_LIMIT = 200;

/**
 * `GET /api/tags` — the tags used by published content, with how many bots and
 * lorebooks carry each one.
 *
 * Every item counts, including `private` and `unlisted` ones: once a character
 * is published it is stored, so its tags exist and add to the usage number.
 *
 * Tags are derived from the content itself rather than stored separately, so a
 * tag only ever exists while at least one item uses it and its count can never
 * drift from reality.
 */
export async function listTags(): Promise<Response> {
  const rows = (await getDb().all(
    `SELECT tag AS name, COUNT(*) AS count
       FROM (
         SELECT value AS tag FROM bots, json_each(bots.tags)
         UNION ALL
         SELECT value AS tag FROM lorebooks, json_each(lorebooks.tags)
       )
      WHERE tag IS NOT NULL AND tag <> ''
      GROUP BY tag
      ORDER BY count DESC, name ASC
      LIMIT ?`,
    TAG_LIMIT,
  )) as { name: string; count: number | bigint }[];

  return json({
    tags: rows.map((row) => ({ name: row.name, count: Number(row.count) })),
  });
}
