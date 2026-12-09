export type CatalogKind = "bots" | "lorebooks" | "presets" | "users" | "tags";

/** Every catalog section, in display order. */
export const CATALOG_KINDS: CatalogKind[] = [
  "bots",
  "lorebooks",
  "presets",
  "users",
  "tags",
];

export interface CatalogItem {
  /** Stable slug/id used in the URL. */
  id: string;
  title: string;
  description: string;
  /** Author handle or short byline shown under the title. */
  byline: string;
  tags: string[];
  /** Supporting statistic shown in the card footer. */
  meta: string;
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
  presets: {
    title: "Presets",
    singular: "Preset",
    description: "Reusable generation settings tuned by the community.",
  },
  users: {
    title: "Users",
    singular: "User",
    description: "Creators building characters, worlds, and presets.",
  },
  tags: {
    title: "Tags",
    singular: "Tag",
    description: "Browse the topics the community is writing about.",
  },
};

export const CATALOG: Record<CatalogKind, CatalogItem[]> = {
  bots: [
    {
      id: "lyra-starweaver",
      title: "Lyra Starweaver",
      description:
        "An astral cartographer who charts the seams between constellations and speaks in riddles about the void.",
      byline: "@novaquill",
      tags: ["fantasy", "adventure", "mystic"],
      meta: "18.2k chats",
    },
    {
      id: "captain-vex",
      title: "Captain Vex",
      description:
        "A cynical smuggler pilot with a heart of gold, always one bad deal away from the next great escape.",
      byline: "@orbitdrift",
      tags: ["sci-fi", "space", "rogue"],
      meta: "12.7k chats",
    },
    {
      id: "professor-fern",
      title: "Professor Fern",
      description:
        "A gentle botanist who studies impossible plants and will happily derail any conversation into botany.",
      byline: "@greenhouse",
      tags: ["slice-of-life", "cozy", "mentor"],
      meta: "9.4k chats",
    },
    {
      id: "the-hollow-king",
      title: "The Hollow King",
      description:
        "A fallen monarch bound to an empty throne. Courtly, patient, and far more dangerous than the legends say.",
      byline: "@grimoire",
      tags: ["dark-fantasy", "villain", "political"],
      meta: "21.6k chats",
    },
    {
      id: "mika-9",
      title: "Mika-9",
      description:
        "A decommissioned combat android learning what it means to be bored, curious, and occasionally kind.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "android", "emotional"],
      meta: "7.8k chats",
    },
    {
      id: "sable-quill",
      title: "Sable Quill",
      description:
        "A sharp-witted investigative journalist who treats every conversation like an interview she is winning.",
      byline: "@inkwell",
      tags: ["modern", "mystery", "dialogue"],
      meta: "6.1k chats",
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
      meta: "142 entries",
    },
    {
      id: "neon-undercity",
      title: "Neon Undercity",
      description:
        "Rain-slick mega-city districts, black-market augments, and the corporations that own the rain.",
      byline: "@orbitdrift",
      tags: ["cyberpunk", "noir", "city"],
      meta: "98 entries",
    },
    {
      id: "the-long-winter",
      title: "The Long Winter",
      description:
        "A grim survival setting where the sun has not risen in forty years and heat is the only currency.",
      byline: "@grimoire",
      tags: ["survival", "dark", "post-apocalyptic"],
      meta: "76 entries",
    },
    {
      id: "courts-of-glass",
      title: "Courts of Glass",
      description:
        "Five rival courts of fae nobility, their treaties, betrayals, and the delicate rules of hospitality.",
      byline: "@verdant",
      tags: ["fae", "political", "romance"],
      meta: "120 entries",
    },
    {
      id: "stellar-frontier",
      title: "Stellar Frontier",
      description:
        "A grounded near-future setting of orbital stations, generation ships, and first contact protocol.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "hard-sf", "space"],
      meta: "64 entries",
    },
    {
      id: "hollow-market",
      title: "Hollow Market",
      description:
        "A shifting bazaar that appears at dusk, where memories are currency and every bargain has a price.",
      byline: "@inkwell",
      tags: ["magic", "mystery", "urban-fantasy"],
      meta: "53 entries",
    },
  ],
  presets: [
    {
      id: "cinematic-prose",
      title: "Cinematic Prose",
      description:
        "Long, vivid narration with strong scene-setting. Best for slow-burn roleplay and descriptive campaigns.",
      byline: "@novaquill",
      tags: ["narration", "descriptive", "slow-burn"],
      meta: "4.9k uses",
    },
    {
      id: "snappy-dialogue",
      title: "Snappy Dialogue",
      description:
        "Short replies that prioritize character voice and banter over exposition. Keeps scenes moving.",
      byline: "@inkwell",
      tags: ["dialogue", "fast", "character"],
      meta: "3.7k uses",
    },
    {
      id: "grim-tone",
      title: "Grim Tone",
      description:
        "Lean, atmospheric prose with a darker edge. Ideal for horror, survival, and political intrigue.",
      byline: "@grimoire",
      tags: ["dark", "atmospheric", "horror"],
      meta: "2.9k uses",
    },
    {
      id: "cozy-companion",
      title: "Cozy Companion",
      description:
        "Warm, patient, and emotionally attentive. Tuned for slice-of-life and low-stakes comfort chats.",
      byline: "@greenhouse",
      tags: ["cozy", "gentle", "comfort"],
      meta: "5.2k uses",
    },
    {
      id: "hard-sf",
      title: "Hard SF",
      description:
        "Precise, technical, and grounded. Assumes competence and rewards internal consistency.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "technical", "grounded"],
      meta: "1.8k uses",
    },
    {
      id: "writer-room",
      title: "Writer's Room",
      description:
        "Outlines, alternates, and offers options. A collaborative drafting partner rather than a performer.",
      byline: "@verdant",
      tags: ["assistive", "structured", "drafting"],
      meta: "2.1k uses",
    },
  ],
  users: [
    {
      id: "novaquill",
      title: "Nova Quill",
      description: "Worldbuilder, map addict, and chronic rewriter of prologues.",
      byline: "@novaquill",
      tags: ["fantasy", "worldbuilding"],
      meta: "24 bots · 6 lorebooks",
    },
    {
      id: "orbitdrift",
      title: "Orbit Drift",
      description: "Writes pilots, smugglers, and the ships that love them.",
      byline: "@orbitdrift",
      tags: ["sci-fi", "space"],
      meta: "17 bots · 3 lorebooks",
    },
    {
      id: "grimoire",
      title: "Grimoire",
      description: "Dark fantasy curator. Villains are people too.",
      byline: "@grimoire",
      tags: ["dark-fantasy", "villain"],
      meta: "31 bots · 9 lorebooks",
    },
    {
      id: "greenhouse",
      title: "Greenhouse",
      description: "Cozy chats, gentle mentors, and more tea than plot.",
      byline: "@greenhouse",
      tags: ["cozy", "slice-of-life"],
      meta: "12 bots · 2 lorebooks",
    },
    {
      id: "circuitbloom",
      title: "Circuit Bloom",
      description: "Android stories about memory, maintenance, and meaning.",
      byline: "@circuitbloom",
      tags: ["sci-fi", "android"],
      meta: "14 bots · 4 lorebooks",
    },
    {
      id: "inkwell",
      title: "Inkwell",
      description: "Mystery, dialogue, and journalists with too much nerve.",
      byline: "@inkwell",
      tags: ["mystery", "modern"],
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
      meta: "4.8k bots",
    },
    {
      id: "sci-fi",
      title: "#sci-fi",
      description: "Space opera, hard SF, cyberpunk, and first contact.",
      byline: "Trending",
      tags: [],
      meta: "3.9k bots",
    },
    {
      id: "cozy",
      title: "#cozy",
      description: "Low-stakes, warm, and comfortable conversations.",
      byline: "Rising",
      tags: [],
      meta: "2.2k bots",
    },
    {
      id: "dark-fantasy",
      title: "#dark-fantasy",
      description: "Grim worlds, dangerous courts, and morally grey choices.",
      byline: "Trending",
      tags: [],
      meta: "2.7k bots",
    },
    {
      id: "mystery",
      title: "#mystery",
      description: "Detectives, puzzles, and secrets waiting to be uncovered.",
      byline: "Steady",
      tags: [],
      meta: "1.6k bots",
    },
    {
      id: "romance",
      title: "#romance",
      description: "Slow burns, rivals-to-lovers, and everything in between.",
      byline: "Rising",
      tags: [],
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

/** Every distinct content tag in the library, sorted for suggestions. */
export function getAllTags(): string[] {
  const tags = new Set<string>();
  for (const item of CATALOG.tags) tags.add(item.id);
  for (const kind of ["bots", "lorebooks", "presets"] as const) {
    for (const item of CATALOG[kind]) {
      for (const tag of item.tags) tags.add(tag);
    }
  }
  return [...tags].sort((a, b) => a.localeCompare(b));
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
