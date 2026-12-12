import { z } from "zod";

/**
 * Hidden behaviour directives. Each choice maps to a sentence that is folded
 * into the bot's system prompt without ever being shown as raw text.
 */
export const behaviorSchema = z.object({
  nsfw: z.enum(["suppress", "neutral", "allow", "impose"]),
  romance: z.enum(["suppress", "neutral", "allow", "impose"]),
  violence: z.enum(["suppress", "neutral", "allow"]),
  profanity: z.enum(["clean", "neutral", "unfiltered"]),
  length: z.enum(["short", "medium", "long", "match"]),
  style: z.enum(["dialogue", "balanced", "narrative"]),
  initiative: z.enum(["passive", "balanced", "proactive"]),
  pov: z.enum(["first", "second", "third"]),
});
export type BehaviorSettings = z.infer<typeof behaviorSchema>;

export interface BehaviorChoice {
  value: string;
  label: string;
  /** Short explanation shown under the selected control. */
  hint: string;
  /** The line appended to the hidden system prompt. */
  snippet: string;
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
        label: "Impose",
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
        label: "Impose",
        hint: "Initiates and escalates intimacy.",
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
    id: "length",
    label: "Reply length",
    choices: [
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
    id: "initiative",
    label: "Initiative",
    choices: [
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
        value: "first",
        label: "First person",
        hint: "Writes as \u201cI\u201d.",
        snippet: 'Write in the first person, using "I" for your character.',
      },
      {
        value: "second",
        label: "Second person",
        hint: "Addresses the user as \u201cyou\u201d.",
        snippet:
          'Write in the second person, describing the user\'s actions and addressing them as "you".',
      },
      {
        value: "third",
        label: "Third person",
        hint: "Refers to the character as \u201che/she/they\u201d.",
        snippet:
          'Write in the third person, referring to your character as "he", "she", or "they" as appropriate.',
      },
    ],
  },
];

export const DEFAULT_BEHAVIOR: BehaviorSettings = {
  nsfw: "neutral",
  romance: "neutral",
  violence: "neutral",
  profanity: "neutral",
  length: "match",
  style: "balanced",
  initiative: "balanced",
  pov: "first",
};

/** The hidden lines contributed by the current behaviour choices. */
export function behaviorSnippets(behavior: BehaviorSettings): string[] {
  return BEHAVIOR_GROUPS.flatMap((group) => {
    const choice = group.choices.find((entry) => entry.value === behavior[group.id]);
    return choice ? [choice.snippet] : [];
  });
}

/**
 * Compose the full system prompt: description, scenario, then every selected
 * behaviour snippet.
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
