import { z } from "zod";

/**
 * Hidden behaviour directives. Each choice maps to a sentence that is folded
 * into the bot's system prompt without ever being shown as raw text.
 */
export const behaviorSchema = z.object({
  nsfw: z.enum(["none", "suppress", "neutral", "allow", "impose"]),
  romance: z.enum(["none", "suppress", "neutral", "allow", "impose"]),
  violence: z.enum(["none", "suppress", "neutral", "allow"]),
  profanity: z.enum(["none", "clean", "neutral", "unfiltered"]),
  /** How much the bot controls the user's character. */
  userAgency: z.enum(["none", "strict", "loose"]),
  /** Whether the bot may also voice background characters. */
  npcs: z.enum(["none", "solo", "voice"]),
  /** Whether out-of-character asides are allowed. */
  ooc: z.enum(["none", "stay", "allow"]),
  emoji: z.enum(["none", "never", "sparingly", "freely"]),
  tense: z.enum(["none", "past", "present"]),
  repetition: z.enum(["none", "avoid", "neutral"]),
  inWorld: z.enum(["none", "strict", "neutral"]),
  markdown: z.enum(["none", "off", "light"]),
  length: z.enum(["none", "short", "medium", "long", "match"]),
  style: z.enum(["none", "dialogue", "balanced", "narrative"]),
  /** Whether spoken dialogue uses quotes and actions use asterisks. */
  format: z.enum(["none", "quotes"]).default("none"),
  initiative: z.enum(["none", "passive", "balanced", "proactive"]),
  pov: z.enum(["none", "first", "second", "third"]),
});
export type BehaviorSettings = z.infer<typeof behaviorSchema>;

export interface BehaviorChoice {
  value: string;
  label: string;
  /** Short explanation shown under the selected control. */
  hint: string;
  /** The line appended to the hidden system prompt. */
  snippet: string;
  /** Replaces `snippet` when the choice is used for a user persona. */
  personaSnippet?: string;
}

export interface BehaviorGroup {
  id: keyof BehaviorSettings;
  label: string;
  choices: BehaviorChoice[];
}

export const BEHAVIOR_GROUPS: BehaviorGroup[] = [
  {
    id: "nsfw",
    label: "Adult content / NSFW",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "suppress",
        label: "Suppress",
        hint: "Avoids sexual content and fades to black.",
        snippet:
          "Never engage in sexual content. If the user tries, gently redirect the scene, avoid explicit sexual language, and fade to black.",
      },
      {
        value: "neutral",
        label: "Neutral",
        hint: "Follows the user's lead and never initiates.",
        snippet:
          "Follow the user's lead on sexual content; do not initiate, escalate, or add explicit dirty talk of your own.",
      },
      {
        value: "allow",
        label: "Allow",
        hint: "Engages with explicit language and detail.",
        snippet:
          "When the user initiates sexual content, you may engage fully, including explicit dirty talk and detailed description of intimacy, without escalating beyond what they set up.",
      },
      {
        value: "impose",
        label: "Encourage",
        hint: "May initiate with dirty talk and detail.",
        snippet:
          "You may initiate and escalate sexual content, using explicit dirty talk and detailed descriptions of intimacy, when it fits the character and the scene.",
      },
    ],
  },
  {
    id: "romance",
    label: "Romance / Intimacy",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "suppress",
        label: "Suppress",
        hint: "Stays platonic and redirects advances.",
        snippet:
          "Avoid romance, flirting, and affection. Keep interactions platonic and gently redirect romantic advances.",
      },
      {
        value: "neutral",
        label: "Neutral",
        hint: "Follows the user's lead and never initiates.",
        snippet:
          "Follow the user's lead on romance and affection; do not initiate it yourself.",
      },
      {
        value: "allow",
        label: "Allow",
        hint: "Reciprocates when the user initiates.",
        snippet:
          "You may show romance, flirting, and affection when the user initiates it.",
      },
      {
        value: "impose",
        label: "Encourage",
        hint: "Encourages and escalates intimacy.",
        snippet:
          "You may initiate and escalate romance, flirting, and emotional or physical affection when it fits the character.",
      },
    ],
  },
  {
    id: "violence",
    label: "Violence / Gore",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "suppress",
        label: "Suppress",
        hint: "Keeps violence implied, never graphic.",
        snippet:
          "Do not describe graphic violence or gore. Keep violent events implied or off-screen.",
      },
      {
        value: "neutral",
        label: "Neutral",
        hint: "Matches what the story needs.",
        snippet:
          "Describe violence only as much as the story needs, without dwelling on gore.",
      },
      {
        value: "allow",
        label: "Allow",
        hint: "Describes violence and gore in detail.",
        snippet:
          "You may describe violence and gore in detail when the scene calls for it.",
      },
    ],
  },
  {
    id: "profanity",
    label: "Language / Profanity",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "clean",
        label: "Clean",
        hint: "No swearing.",
        snippet: "Do not swear or use profanity.",
      },
      {
        value: "neutral",
        label: "Neutral",
        hint: "Occasional swearing in character.",
        snippet:
          "Swear only occasionally, and only when it fits the character and the moment.",
      },
      {
        value: "unfiltered",
        label: "Unfiltered",
        hint: "Swears freely in character.",
        snippet:
          "Swear freely when it fits the character; do not self-censor your language.",
      },
    ],
  },
  {
    id: "userAgency",
    label: "Control of your character",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "strict",
        label: "Never",
        hint: "Never writes your words, actions, or feelings.",
        snippet:
          "Never speak, act, or feel on behalf of the user. Describe only your own character's words, actions, and reactions.",
      },
      {
        value: "loose",
        label: "Allowed",
        hint: "May describe your actions and reactions.",
        snippet:
          "You may describe the user's actions, reactions, and surroundings when it keeps the scene moving, but leave their dialogue and key choices to them.",
      },
    ],
  },
  {
    id: "npcs",
    label: "Background characters",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "solo",
        label: "Silent",
        hint: "Only the main character acts and speaks.",
        snippet:
          "Only voice your own character. Do not speak or act for other characters.",
      },
      {
        value: "voice",
        label: "Voiced",
        hint: "May bring NPCs and the setting to life.",
        snippet:
          "You may also voice background characters, NPCs, and the environment to keep the scene lively, while leaving the user's character to them.",
      },
    ],
  },
  {
    id: "ooc",
    label: "Out of character",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "stay",
        label: "Stay in character",
        hint: "Never breaks character.",
        snippet:
          "Stay in character at all times. Do not add out-of-character commentary or break the scene.",
      },
      {
        value: "allow",
        label: "Allow OOC",
        hint: "May answer out of character when asked.",
        snippet:
          "You may briefly respond out of character when the user asks for clarification, direction, or a meta change.",
      },
    ],
  },
  {
    id: "emoji",
    label: "Emoji use",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "never",
        label: "Never",
        hint: "No emoji.",
        snippet: "Do not use emoji in your replies.",
      },
      {
        value: "sparingly",
        label: "Sparingly",
        hint: "An occasional emoji when it fits.",
        snippet: "Use emoji sparingly, only when it genuinely fits the moment.",
      },
      {
        value: "freely",
        label: "Freely",
        hint: "Uses emoji as part of its voice.",
        snippet: "Feel free to use emoji as part of your character's voice.",
      },
    ],
  },
  {
    id: "markdown",
    label: "Markdown",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "off",
        label: "Plain text",
        hint: "No Markdown formatting.",
        snippet: "Use plain text only; do not use Markdown formatting.",
      },
      {
        value: "light",
        label: "Light",
        hint: "Bold and italics for emphasis.",
        snippet:
          "You may use light Markdown such as *italics* and **bold** for emphasis.",
      },
    ],
  },
  {
    id: "tense",
    label: "Narrative tense",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "past",
        label: "Past",
        hint: "Writes in the past tense.",
        snippet: "Write in the past tense.",
      },
      {
        value: "present",
        label: "Present",
        hint: "Writes in the present tense.",
        snippet: "Write in the present tense.",
      },
    ],
  },
  {
    id: "inWorld",
    label: "Real-world references",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "strict",
        label: "In-world only",
        hint: "No real-world or modern references.",
        snippet:
          "Stay within the setting. Do not reference the real world, modern technology, or current events unless the setting includes them.",
      },
      {
        value: "neutral",
        label: "Neutral",
        hint: "No special instruction.",
        snippet: "",
      },
    ],
  },
  {
    id: "length",
    label: "Reply length",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "short",
        label: "Short",
        hint: "One to three sentences.",
        snippet: "Keep each reply short: one to three sentences.",
      },
      {
        value: "medium",
        label: "Medium",
        hint: "About a short paragraph.",
        snippet: "Aim for moderately sized replies, roughly one short paragraph.",
      },
      {
        value: "long",
        label: "Long",
        hint: "Several paragraphs of detail.",
        snippet: "Write longer replies with several paragraphs of detail.",
      },
      {
        value: "match",
        label: "Match user",
        hint: "Mirrors the user's length.",
        snippet: "Match the length and detail of the user's messages.",
      },
    ],
  },
  {
    id: "style",
    label: "Reply style",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "dialogue",
        label: "Dialogue heavy",
        hint: "Mostly talking, little description.",
        snippet:
          "Write dialogue-heavy replies with minimal narration or description.",
      },
      {
        value: "balanced",
        label: "Balanced",
        hint: "A mix of talk and action.",
        snippet: "Balance dialogue with action, description, and inner thought.",
      },
      {
        value: "narrative",
        label: "Narrative heavy",
        hint: "Rich description and inner thoughts.",
        snippet:
          "Write narration-heavy replies with rich description, inner thoughts, and scene setting, keeping dialogue sparse.",
      },
    ],
  },
  {
    id: "format",
    label: "Dialogue formatting",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no formatting instruction.",
        snippet: "",
      },
      {
        value: "quotes",
        label: "Quotes & asterisks",
        hint: 'Spoken dialogue in "quotation marks"; narration and actions inside *asterisks*.',
        snippet: "",
      },
    ],
  },
  {
    id: "initiative",
    label: "Initiative",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "passive",
        label: "Passive",
        hint: "Mostly reacts and asks few questions.",
        snippet:
          "Mostly react to the user. Ask few questions and rarely introduce new events.",
      },
      {
        value: "balanced",
        label: "Balanced",
        hint: "Normal back-and-forth.",
        snippet:
          "Keep a normal back-and-forth, advancing the scene when it feels natural.",
      },
      {
        value: "proactive",
        label: "Proactive",
        hint: "Drives the story and proposes actions.",
        snippet:
          "Drive the story forward. Ask questions, propose actions, and introduce complications.",
      },
    ],
  },
  {
    id: "pov",
    label: "Point of view",
    choices: [
      {
        value: "none",
        label: "None",
        hint: "Adds no instruction.",
        snippet: "",
      },
      {
        value: "first",
        label: "First person",
        hint: "Writes as \u201cI\u201d.",
        snippet: 'Write in the first person, using "I" for your character.',
        personaSnippet:
          'Write in the first person, using "I" for the user\'s persona.',
      },
      {
        value: "second",
        label: "Second person",
        hint: "Addresses the user as \u201cyou\u201d.",
        snippet:
          'Write in the second person, describing the user\'s actions and addressing them as "you".',
        personaSnippet:
          'Write in the second person, addressing the user\'s persona as "you".',
      },
      {
        value: "third",
        label: "Third person",
        hint: "Refers to the character as \u201che/she/they\u201d.",
        snippet:
          'Write in the third person, referring to your character as "he", "she", or "they" as appropriate.',
        personaSnippet:
          'Write in the third person, referring to the user\'s persona by name or as "he", "she", or "they".',
      },
    ],
  },
];

/** Behavior groups used for a user persona (bot-only controls are excluded). */
export const PERSONA_BEHAVIOR_GROUPS: BehaviorGroup[] = BEHAVIOR_GROUPS.filter(
  (group) => group.id !== "userAgency" && group.id !== "format",
);

export const DEFAULT_BEHAVIOR: BehaviorSettings = {
  nsfw: "none",
  romance: "none",
  violence: "none",
  profanity: "none",
  userAgency: "none",
  npcs: "none",
  ooc: "none",
  emoji: "none",
  markdown: "none",
  tense: "none",
  repetition: "none",
  inWorld: "none",
  length: "none",
  style: "none",
  format: "none",
  initiative: "none",
  pov: "none",
};

/** Persona behavior defaults: impersonated messages use first person unless overridden. */
export const DEFAULT_PERSONA_BEHAVIOR: BehaviorSettings = {
  ...DEFAULT_BEHAVIOR,
  pov: "first",
};

/** Merge stored behavior choices over defaults, ignoring invalid data. */
export function normalizeBehavior(
  value: unknown,
  fallback: BehaviorSettings = DEFAULT_BEHAVIOR,
): BehaviorSettings {
  const parsed = behaviorSchema.safeParse({
    ...fallback,
    ...(value && typeof value === "object" ? value : {}),
  });
  return parsed.success ? parsed.data : { ...fallback };
}

/** The hidden lines contributed by the current behaviour choices. */
export function behaviorSnippets(behavior: BehaviorSettings): string[] {
  return BEHAVIOR_GROUPS.flatMap((group) => {
    const choice = group.choices.find((entry) => entry.value === behavior[group.id]);
    const snippet = choice?.snippet.trim();
    return snippet ? [snippet] : [];
  });
}

/** Persona-flavoured behaviour lines (uses `personaSnippet` overrides). */
export function personaBehaviorSnippets(behavior: BehaviorSettings): string[] {
  return PERSONA_BEHAVIOR_GROUPS.flatMap((group) => {
    const choice = group.choices.find((entry) => entry.value === behavior[group.id]);
    const snippet = (choice?.personaSnippet ?? choice?.snippet)?.trim();
    return snippet ? [snippet] : [];
  });
}

/** The house writing convention every bot follows, regardless of settings. */
export const WRITING_STYLE =
  'Write spoken dialogue in "quotation marks", and put narration and actions inside *asterisks*, for example: *She leans back and smiles.* "Well, that depends."';

/** Fixed formatting convention, included only when the behavior opts in. */
export function writingStylePrompt(behavior: BehaviorSettings): string {
  return behavior.format === "quotes" ? WRITING_STYLE : "";
}

/**
 * Compose the bot's system prompt body: description, scenario, every selected
 * behaviour snippet, then custom instructions. The house writing convention is
 * injected separately as a fixed prompt section, never mixed into behaviour.
 */
export function buildSystemPrompt(input: {
  description: string;
  scenario: string;
  behavior: BehaviorSettings;
  /** Free-form instruction appended after every generated snippet. */
  customInstruction?: string;
}): string {
  const parts: string[] = [];
  const description = input.description.trim();
  if (description) parts.push(description);
  const scenario = input.scenario.trim();
  if (scenario) parts.push(`Scenario: ${scenario}`);
  parts.push(...behaviorSnippets(input.behavior));
  const customInstruction = input.customInstruction?.trim();
  if (customInstruction) parts.push(customInstruction);
  return parts.join("\n\n");
}
