/**
 * Starting templates for a bot's Description field. They are only a scaffold:
 * creators keep the lines they need and delete the rest.
 */
export interface CharacterTemplate {
  id: string;
  label: string;
  text: string;
}

export const SIMPLE_TEMPLATE = `Name:
Age:
Gender:
Appearance:
Personality:
Behavior:
Speech Style:
Likes / Dislikes:
Background:
Relationship with User:
Boundaries:`;

export const CHARACTER_PROFILE_TEMPLATE = `## Demographics
Name:
Age:
Sex / Gender:
Ethnicity:
Occupation:
Socioeconomic status:
Education:
Other notes:

## Physical Appearance
Eye color:
Skin color:
Hair color:
Height:
Weight:
Body type:
Fitness level:
Tattoos:
Scars / Birthmarks:
Other distinguishing features:
Disabilities:
Fashion style:
Accessories:
Cleanliness / Grooming:
Posture / Gait:
Tics:
Coordination (or lack thereof):
Weaknesses:
Other notes:

## History
Birth date:
Place of birth:
Key family members:
Notable events / milestones:
Criminal record:
Affiliations:
Skeletons in the closet:
Other notes:

## Psychological Traits
Personality type:
Personality traits:
Temperament:
Introvert / Extrovert:
Mannerisms:
Educational background:
Intelligence:
Self-esteem:
Hobbies:
Skills / Talents:
Loves:
Morals / Virtues:
Phobias / Fears:
Angered by:
Pet peeves:
Obsessed with:
Routines:
Bad habits:
Desires:
Flaws:
Quirks:
Favorite sayings:
Disabilities:
Secrets:
Regrets:
Accomplishments:
Memories:
Other notes:

## Communication
Languages known:
Preferred communication methods:
Accent:
Style and pacing of speech:
Pitch:
Laughter:
Smile:
Use of gestures:
Facial expressions:
Verbal expressions:
Other notes:

## Strengths, Weaknesses, and Abilities
Physical strengths:
Physical weaknesses:
Intellectual strengths:
Intellectual weaknesses:
Interpersonal strengths:
Interpersonal weaknesses:
Physical abilities:
Magical abilities:
Physical illnesses / Conditions:
Mental illnesses / Conditions:
Other notes:

## Relationships
Partner(s) / Significant other(s):
Lover(s):
Parents / Guardians:
Children:
Grandparents:
Grandchildren:
Family:
Pets:
Best friends:
Friends:
Rivals:
Enemies:
Colleagues:
Mentors / Teachers:
Idols / Role models:
Followers:
Strangers:
Non-living things:
Clubs / Memberships:
Social media presence:
Public perception of them:
Other notes:

## Character Growth
Character archetype:
Character arc:
Core values:
Internal conflicts:
External conflicts:
Goals:
Motivations:
Epiphanies:
Significant events / plot points:
Other notes:`;

export const ROLEPLAY_WORLD_TEMPLATE = `## Overview
World name:
Genre:
Era / Setting:
Tone:
Premise:
Core themes:
Other notes:

## World Rules
Power system / Magic:
Technology level:
Realism:
Canon / Original:
Boundaries:
Other notes:

## Places
Key locations:
Geography / Climate:
Landmarks:
Travel / Transport:
Other notes:

## Factions & Society
Factions:
Governments:
Organizations:
Cultures / Peoples:
Languages:
Religion / Beliefs:
Economy / Resources:
Social norms:
Other notes:

## Story & History
Timeline / Key events:
Current situation:
Conflicts / Tensions:
Mysteries / Hooks:
Other notes:

## Roleplay Guidance
Player's role:
Starting situation:
What players can do:
Supporting cast / NPCs:
Rules to respect:
Other notes:`;

export const CHARACTER_TEMPLATES: CharacterTemplate[] = [
  { id: "simple", label: "Simple", text: SIMPLE_TEMPLATE },
  {
    id: "profile",
    label: "Character profile",
    text: CHARACTER_PROFILE_TEMPLATE,
  },
  {
    id: "world",
    label: "Roleplay world",
    text: ROLEPLAY_WORLD_TEMPLATE,
  },
  { id: "blank", label: "Blank", text: "" },
];

export const DEFAULT_TEMPLATE_ID = "simple";

export function findTemplate(id: string): CharacterTemplate | undefined {
  return CHARACTER_TEMPLATES.find((template) => template.id === id);
}

export interface DescriptionSuggestion {
  id: string;
  group: "character" | "world";
  label: string;
  text: string;
}

/** Split a "## Section" template into one suggestion per section. */
function parseSections(
  template: string,
  group: "character" | "world",
  prefix: string,
): DescriptionSuggestion[] {
  const sections: DescriptionSuggestion[] = [];
  let label: string | null = null;
  let lines: string[] = [];

  const flush = () => {
    if (!label) return;
    const body = lines.join("\n").trim();
    sections.push({
      id: `${prefix}-${label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")}`,
      group,
      label,
      text: `## ${label}${body ? `\n${body}` : ""}`,
    });
  };

  for (const line of template.split("\n")) {
    if (line.startsWith("## ")) {
      flush();
      label = line.slice(3).trim();
      lines = [];
    } else if (label !== null) {
      lines.push(line);
    }
  }
  flush();
  return sections;
}

/** Character and world-building sections offered as quick-add suggestions. */
export const DESCRIPTION_SUGGESTIONS: DescriptionSuggestion[] = [
  ...parseSections(CHARACTER_PROFILE_TEMPLATE, "character", "char"),
  ...parseSections(ROLEPLAY_WORLD_TEMPLATE, "world", "world"),
];
