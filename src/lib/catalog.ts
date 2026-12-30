export type CatalogKind = "bots" | "lorebooks" | "users" | "tags";

import type { Visibility } from "./schemas";

/** Every catalog section, in display order. */
export const CATALOG_KINDS: CatalogKind[] = [
  "bots",
  "lorebooks",
  "users",
  "tags",
];

/** Languages offered by the catalog's language filter. */
export const LANGUAGES = [
  "English",
  "Spanish",
  "Portuguese",
  "French",
  "German",
  "Italian",
  "Japanese",
  "Korean",
  "Chinese",
  "Russian",
  "Arabic",
  "Hindi",
] as const;

export interface CatalogItem {
  /** Stable slug/id used in the URL. */
  id: string;
  title: string;
  description: string;
  /** Author handle or short byline shown under the title. */
  byline: string;
  /** Creator's subscription tier, shown as a badge beside the handle. */
  authorPlan?: import("./ink").InkTierId | null;
  tags: string[];
  /** Languages the content is available in. */
  languages: string[];
  /** Supporting statistic shown in the card footer. */
  meta: string;
  /** Square artwork for bots and lorebooks. */
  avatarUrl?: string | null;
  /** Engagement and size stats shown on content cards when known. */
  stats?: {
    likes?: number;
    dislikes?: number;
    favorites?: number;
    totalTokens?: number;
    sessions?: number;
    messagesReceived?: number;
    entries?: number;
  };
  /** Whether the item is marked NSFW, so viewers can filter it out. */
  nsfw?: boolean;
  /** Who can find and open the content. */
  visibility?: Visibility;
  /**
   * When the item was published, in ms. Cards from the API carry it so "Latest" is a
   * real order; fixture rows leave it out and keep their list order.
   */
  createdAt?: number;
}

export interface CatalogMeta {
  title: string;
  singular: string;
  description: string;
  createLabel?: string;
}

export const CATALOG_META: Record<CatalogKind, CatalogMeta> = {
  bots: {
    title: "Bots",
    singular: "Bot",
    description: "Discover roleplay characters, assistants, and companions.",
    createLabel: "Create bot",
  },
  lorebooks: {
    title: "Lorebooks",
    singular: "Lorebook",
    description: "Worlds, settings, and reference knowledge for your stories.",
    createLabel: "Create lorebook",
  },
  users: {
    title: "Users",
    singular: "User",
    description: "Creators building characters, worlds, and lorebooks.",
  },
  tags: {
    title: "Tags",
    singular: "Tag",
    description: "Browse the topics the community is writing about.",
  },
};

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;
const NOW = Date.now();

export const CATALOG: Record<CatalogKind, CatalogItem[]> = {
  bots: [
    {
      id: "lyra-starweaver",
      title: "Lyra Starweaver",
      description:
        "An astral cartographer who charts the seams between constellations and speaks in riddles about the void.",
      byline: "@novaquill",
      tags: ["fantasy", "adventure", "mystic"],
      languages: ["English", "Spanish"],
      meta: "18.2k chats",
      createdAt: NOW - 5 * DAY,
    },
    {
      id: "captain-vex",
      title: "Captain Vex",
      description:
        "A cynical smuggler pilot with a heart of gold, always one bad deal away from the next great escape.",
      byline: "@orbitdrift",
      tags: ["sci-fi", "space", "rogue"],
      languages: ["English"],
      meta: "12.7k chats",
      createdAt: NOW - 3 * HOUR,
    },
    {
      id: "professor-fern",
      title: "Professor Fern",
      description:
        "A gentle botanist who studies impossible plants and will happily derail any conversation into botany.",
      byline: "@greenhouse",
      tags: ["slice-of-life", "cozy", "mentor"],
      languages: ["English", "French"],
      meta: "9.4k chats",
      createdAt: NOW - 2 * WEEK,
    },
    {
      id: "the-hollow-king",
      title: "The Hollow King",
      description:
        "A fallen monarch bound to an empty throne. Courtly, patient, and far more dangerous than the legends say.",
      byline: "@grimoire",
      tags: ["dark-fantasy", "villain", "political"],
      languages: ["English", "German"],
      meta: "21.6k chats",
      createdAt: NOW - 8 * MONTH,
    },
    {
      id: "mika-9",
      title: "Mika-9",
      description:
        "A decommissioned combat android learning what it means to be bored, curious, and occasionally kind.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "android", "emotional"],
      languages: ["English", "Japanese"],
      meta: "7.8k chats",
      createdAt: NOW - YEAR,
    },
    {
      id: "sable-quill",
      title: "Sable Quill",
      description:
        "A sharp-witted investigative journalist who treats every conversation like an interview she is winning.",
      byline: "@inkwell",
      tags: ["modern", "mystery", "dialogue"],
      languages: ["English", "Portuguese"],
      meta: "6.1k chats",
      createdAt: NOW - 12 * HOUR,
    },
  ],
  lorebooks: [
    {
      id: "aetheria-atlas",
      title: "Aetheria Atlas",
      description:
        "A floating-island world of fractured sky-realms, airship trade routes, and storm temples.",
      byline: "@novaquill",
      tags: ["fantasy", "worldbuilding", "sky"],
      languages: ["English", "Spanish"],
      meta: "142 entries",
      createdAt: NOW - DAY,
    },
    {
      id: "neon-undercity",
      title: "Neon Undercity",
      description:
        "Rain-slick mega-city districts, black-market augments, and the corporations that own the rain.",
      byline: "@orbitdrift",
      tags: ["cyberpunk", "noir", "city"],
      languages: ["English", "Japanese"],
      meta: "98 entries",
      createdAt: NOW - 4 * HOUR,
    },
    {
      id: "the-long-winter",
      title: "The Long Winter",
      description:
        "A grim survival setting where the sun has not risen in forty years and heat is the only currency.",
      byline: "@grimoire",
      tags: ["survival", "dark", "post-apocalyptic"],
      languages: ["English", "Russian"],
      meta: "76 entries",
      createdAt: NOW - 3 * WEEK,
    },
    {
      id: "courts-of-glass",
      title: "Courts of Glass",
      description:
        "Five rival courts of fae nobility, their treaties, betrayals, and the delicate rules of hospitality.",
      byline: "@verdant",
      tags: ["fae", "political", "romance"],
      languages: ["English", "French"],
      meta: "120 entries",
      createdAt: NOW - 6 * MONTH,
    },
    {
      id: "stellar-frontier",
      title: "Stellar Frontier",
      description:
        "A grounded near-future setting of orbital stations, generation ships, and first contact protocol.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "hard-sf", "space"],
      languages: ["English"],
      meta: "64 entries",
      createdAt: NOW - YEAR,
    },
    {
      id: "hollow-market",
      title: "Hollow Market",
      description:
        "A shifting bazaar that appears at dusk, where memories are currency and every bargain has a price.",
      byline: "@inkwell",
      tags: ["magic", "mystery", "urban-fantasy"],
      languages: ["English", "Portuguese"],
      meta: "53 entries",
      createdAt: NOW - 2 * MONTH,
    },
  ],
  users: [
    {
      id: "novaquill",
      title: "Nova Quill",
      description: "Worldbuilder, map addict, and chronic rewriter of prologues.",
      byline: "@novaquill",
      tags: ["fantasy", "worldbuilding"],
      languages: ["English", "Spanish"],
      meta: "24 bots · 6 lorebooks",
    },
    {
      id: "orbitdrift",
      title: "Orbit Drift",
      description: "Writes pilots, smugglers, and the ships that love them.",
      byline: "@orbitdrift",
      tags: ["sci-fi", "space"],
      languages: ["English"],
      meta: "17 bots · 3 lorebooks",
    },
    {
      id: "grimoire",
      title: "Grimoire",
      description: "Dark fantasy curator. Villains are people too.",
      byline: "@grimoire",
      tags: ["dark-fantasy", "villain"],
      languages: ["English", "German"],
      meta: "31 bots · 9 lorebooks",
    },
    {
      id: "greenhouse",
      title: "Greenhouse",
      description: "Cozy chats, gentle mentors, and more tea than plot.",
      byline: "@greenhouse",
      tags: ["cozy", "slice-of-life"],
      languages: ["English", "French"],
      meta: "12 bots · 2 lorebooks",
    },
    {
      id: "circuitbloom",
      title: "Circuit Bloom",
      description: "Android stories about memory, maintenance, and meaning.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "android"],
      languages: ["English", "Japanese"],
      meta: "14 bots · 4 lorebooks",
    },
    {
      id: "inkwell",
      title: "Inkwell",
      description: "Mystery, dialogue, and journalists with too much nerve.",
      byline: "@inkwell",
      tags: ["mystery", "modern"],
      languages: ["English"],
      meta: "9 bots · 2 lorebooks",
    },
  ],
  tags: [
    {
      id: "fantasy",
      title: "#fantasy",
      description: "High fantasy, low fantasy, and everything with a dragon in it.",
      byline: "Trending",
      tags: [],
      languages: ["English", "Spanish"],
      meta: "4.8k bots",
    },
    {
      id: "sci-fi",
      title: "#sci-fi",
      description: "Space opera, hard SF, cyberpunk, and first contact.",
      byline: "Trending",
      tags: [],
      languages: ["English"],
      meta: "3.9k bots",
    },
    {
      id: "cozy",
      title: "#cozy",
      description: "Low-stakes, warm, and comfortable conversations.",
      byline: "Rising",
      tags: [],
      languages: ["English"],
      meta: "2.2k bots",
    },
    {
      id: "dark-fantasy",
      title: "#dark-fantasy",
      description: "Grim worlds, dangerous courts, and morally grey choices.",
      byline: "Trending",
      tags: [],
      languages: ["English", "German"],
      meta: "2.7k bots",
    },
    {
      id: "mystery",
      title: "#mystery",
      description: "Detectives, puzzles, and secrets waiting to be uncovered.",
      byline: "Steady",
      tags: [],
      languages: ["English"],
      meta: "1.6k bots",
    },
    {
      id: "romance",
      title: "#romance",
      description: "Slow burns, rivals-to-lovers, and everything in between.",
      byline: "Rising",
      tags: [],
      languages: ["English", "French"],
      meta: "3.1k bots",
    },
  ],
};

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

export function matcher(query: string): (item: CatalogItem) => boolean {
  const needle = normalize(query);
  if (!needle) return () => true;
  return (item) =>
    normalize(item.title).includes(needle) ||
    normalize(item.description).includes(needle) ||
    normalize(item.byline).includes(needle) ||
    item.tags.some((tag) => normalize(tag).includes(needle));
}

export function getCatalog(kind: CatalogKind): CatalogItem[] {
  return CATALOG[kind];
}

export function searchCatalog(kind: CatalogKind, query: string): CatalogItem[] {
  return getCatalog(kind).filter(matcher(query));
}

export function findCatalogItem(
  kind: CatalogKind,
  id: string,
): CatalogItem | undefined {
  const needle = normalize(decodeURIComponent(id));
  return getCatalog(kind).find(
    (item) => item.id === needle || normalize(item.title) === needle,
  );
}
