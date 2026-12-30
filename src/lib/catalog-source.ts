import { getCatalog, type CatalogItem, type CatalogKind } from "./catalog";
import { richTextToPlainText } from "./plain-text";
import {
  fetchBots,
  fetchLorebooks,
  fetchTags,
  fetchUsers,
  type BotSummary,
  type LorebookSummary,
} from "./content";

/**
 * Where a catalog page's rows come from.
 *
 * Bots, lorebooks and tags are read from the API — the database is the truth and the
 * fixtures that used to fill these pages are gone from those three. Users is still the
 * fixture list: there is no `/api/users` yet, so it is the one kind that would lie if
 * the community grew.
 */
export async function loadCatalogItems(kind: CatalogKind): Promise<CatalogItem[]> {
  switch (kind) {
    case "bots":
      return (await fetchBots()).map(botToItem);
    case "lorebooks":
      return (await fetchLorebooks()).map(lorebookToItem);
    case "users":
      return (await fetchUsers()).map(userToItem);
    case "tags":
      return (await fetchTags()).map(tagToItem);
    default:
      return getCatalog(kind);
  }
}

const DAY = 24 * 60 * 60 * 1000;

/** "Today", "3 days ago", "5 weeks ago", "8 months ago" — the card footer for a bot. */
function sinceLabel(timestamp: number): string {
  const days = Math.floor((Date.now() - timestamp) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  }
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? "" : "s"} ago`;
  }
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

/**
 * A bot's card. `meta` carries when it was published: the API has no chat or view
 * count, and a number nobody measured would sort as if it had been.
 */
function botToItem(bot: BotSummary): CatalogItem {
  return {
    id: bot.slug,
    title: bot.name,
    description: richTextToPlainText(bot.tagline || bot.description),
    byline: bot.byline,
    authorPlan: bot.ownerPlan ?? null,
    tags: bot.tags,
    languages: bot.languages,
    meta: sinceLabel(Number(bot.createdAt)),
    avatarUrl: bot.avatarUrl,
    stats: {
      totalTokens: bot.totalTokens ?? 0,
      likes: bot.likes ?? 0,
      dislikes: bot.dislikes ?? 0,
      favorites: bot.favorites ?? 0,
      sessions: bot.sessions ?? 0,
      messagesReceived: bot.messagesReceived ?? 0,
    },
    nsfw: bot.nsfw,
    visibility: bot.visibility as CatalogItem["visibility"],
    createdAt: Number(bot.createdAt),
  };
}

function lorebookToItem(lorebook: LorebookSummary): CatalogItem {
  return {
    id: lorebook.slug,
    title: lorebook.name,
    description: richTextToPlainText(lorebook.summary),
    byline: lorebook.byline,
    authorPlan: lorebook.ownerPlan ?? null,
    tags: lorebook.tags,
    languages: lorebook.languages,
    meta: `${lorebook.entryCount} ${lorebook.entryCount === 1 ? "entry" : "entries"}`,
    avatarUrl: lorebook.avatarUrl,
    stats: {
      totalTokens: lorebook.totalTokens ?? 0,
      entries: lorebook.entryCount,
      likes: lorebook.likes ?? 0,
      dislikes: lorebook.dislikes ?? 0,
      favorites: lorebook.favorites ?? 0,
    },
    nsfw: lorebook.nsfw,
    visibility: lorebook.visibility as CatalogItem["visibility"],
    createdAt: Number(lorebook.createdAt),
  };
}

/**
 * A user's card: the directory is the real user table now, so the same item
 * shape feeds the catalog, search, and related lists.
 */
function userToItem(user: {
  username: string;
  displayName: string;
  avatarUrl: string | null;
  plan?: import("./ink").InkTierId | null;
}): CatalogItem {
  return {
    id: user.username,
    title: user.displayName,
    description: "",
    byline: `@${user.username}`,
    authorPlan: user.plan ?? null,
    tags: [],
    languages: [],
    meta: "",
    avatarUrl: user.avatarUrl,
  };
}

/**
 * A tag's card. The count is what the API derives from the content — the number of
 * bots and lorebooks carrying it — so it cannot disagree with the catalogs.
 */
function tagToItem(tag: { name: string; count: number }): CatalogItem {
  return {
    id: tag.name,
    title: `#${tag.name}`,
    description: "",
    byline: "Tag",
    tags: [tag.name],
    languages: [],
    meta: `${tag.count} ${tag.count === 1 ? "use" : "uses"}`,
  };
}
