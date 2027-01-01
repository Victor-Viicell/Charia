import {
  behaviorSnippets,
  writingStylePrompt,
  type BehaviorSettings,
} from "./behavior.js";
import { richTextForPrompt } from "./plain-text.js";

export type PromptRole = "system" | "user" | "assistant";

/**
 * Prompt sections ordered for prefix-cache stability: every session-stable
 * block comes first (main -> persona -> character description -> character
 * personality -> scenario -> pinned memories -> post-history instructions ->
 * summary -> chat history). Dynamic keyword-matched World Info is injected at
 * the tail, right before the latest user message, so activating or dropping a
 * lorebook entry never invalidates the cached history prefix.
 */
export type PromptSectionId =
  | "main"
  | "worldInfoBefore"
  | "personaDescription"
  | "charDescription"
  | "charPersonality"
  | "writingStyle"
  | "scenario"
  | "pinnedMemories"
  | "summary"
  | "chatHistory"
  | "postHistory";

export interface PromptSectionMeta {
  id: PromptSectionId;
  label: string;
  hint: string;
  /** Shown in previews when this section has no content yet. */
  placeholder?: string;
}

export const PROMPT_SECTIONS: PromptSectionMeta[] = [
  {
    id: "main",
    label: "Main prompt",
    hint: "Opens every request and names the character and the user.",
  },
  {
    id: "personaDescription",
    label: "Persona",
    hint: "The description of the persona you speak as in this session.",
    placeholder: "Your selected persona's description appears here.",
  },
  {
    id: "charDescription",
    label: "Character description",
    hint: "Who the character is.",
    placeholder: "Describe the character to fill this section.",
  },
  {
    id: "charPersonality",
    label: "System prompt",
    hint: "Behavior settings plus the custom instruction.",
  },
  {
    id: "writingStyle",
    label: "Writing style",
    hint: "Formatting convention for dialogue and narration, when Dialogue formatting is enabled in behavior settings.",
    placeholder:
      "Enabled by the Dialogue formatting behavior setting (Quotes & asterisks).",
  },
  {
    id: "scenario",
    label: "Scenario",
    hint: "Where the scene opens.",
    placeholder: "Add a scenario to give the chat a starting situation.",
  },
  {
    id: "pinnedMemories",
    label: "Pinned memories",
    hint: "Messages you pinned to keep in long-term memory, included in the cached prefix.",
    placeholder:
      "Pinned messages appear here so the character always remembers them.",
  },
  {
    id: "postHistory",
    label: "Post-history instructions",
    hint: "Post-history instruction and reply language. Kept in the cached static prefix for append-only caching.",
    placeholder:
      "Post-history instructions and the session language appear here when set.",
  },
  {
    id: "summary",
    label: "Chat summary",
    hint: "The session's rolling long-term memory summary (updated when old turns are pruned).",
    placeholder:
      "The session's memory summary appears here once one is saved.",
  },
  {
    id: "chatHistory",
    label: "Chat history",
    hint: "Messages along the active branch, appended in order for prefix caching.",
    placeholder: "The active conversation branch appears here.",
  },
  {
    id: "worldInfoBefore",
    label: "World Info",
    hint: "Lorebook entries matched by keywords or marked constant, injected at the tail right before the latest user message so lorebook changes never bust the cached history prefix.",
    placeholder:
      "Matched lorebook entries appear here. Entries marked constant are always included; others activate when a keyword appears in the recent messages within the book's scan depth.",
  },
];

export interface PromptPreviewInput {
  /** Character name used in the main prompt. */
  speaker: string;
  /** User name used in the main prompt; falls back to the persona name. */
  userName?: string;
  description?: string;
  scenario?: string;
  behavior: BehaviorSettings;
  customInstruction?: string;
  postHistoryInstruction?: string;
  language?: string | null;
  persona?: { name?: string; description?: string } | null;
  memorySummary?: string | null;
  pinnedMemories?: string;
  /** Already-matched lorebook entries for the session. */
  worldInfo?: string;
}

export interface BuiltPromptSection extends PromptSectionMeta {
  role: PromptRole;
  content: string;
}

/** "Write X's next reply in a fictional chat between X and Y." */
export function mainPromptText(speaker: string, userName: string): string {
  const char = speaker.trim() || "Assistant";
  const user = userName.trim() || "User";
  return `Write ${char}'s next reply in a fictional chat between ${char} and ${user}.`;
}

/** Behavior snippets only; the fixed writing convention is its own section. */
export function behaviorPromptText(behavior: BehaviorSettings): string {
  return behaviorSnippets(behavior)
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n");
}

/** Compose the ST-ordered prompt sections from plain definition fields. */
export function buildPromptSections(
  input: PromptPreviewInput,
): BuiltPromptSection[] {
  const userName =
    input.userName?.trim() || input.persona?.name?.trim() || "User";
  const contents: Record<PromptSectionId, string> = {
    main: mainPromptText(input.speaker, userName),
    worldInfoBefore: richTextForPrompt(input.worldInfo ?? ""),
    personaDescription: richTextForPrompt(input.persona?.description ?? ""),
    charDescription: richTextForPrompt(input.description ?? ""),
    charPersonality: [
      behaviorPromptText(input.behavior),
      richTextForPrompt(input.customInstruction ?? ""),
    ]
      .filter(Boolean)
      .join("\n\n"),
    writingStyle: writingStylePrompt(input.behavior),
    scenario: richTextForPrompt(input.scenario ?? ""),
    pinnedMemories: richTextForPrompt(input.pinnedMemories ?? "")
      ? `Pinned memories from this chat:\n${richTextForPrompt(input.pinnedMemories ?? "")}`
      : "",
    summary: richTextForPrompt(input.memorySummary ?? "")
      ? `Summary of this chat so far:\n${richTextForPrompt(input.memorySummary ?? "")}`
      : "",
    chatHistory: "",
    postHistory: [
      richTextForPrompt(input.postHistoryInstruction ?? ""),
      input.language?.trim()
        ? `Write the character's replies in ${input.language.trim()}.`
        : "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  };

  return PROMPT_SECTIONS.map((meta) => ({
    ...meta,
    role: "system" as const,
    content: contents[meta.id],
  }));
}
