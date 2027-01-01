import { useNavigate, useParams } from "@solidjs/router";
import { For, Loading, Show, createEffect, createMemo, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import { CatalogCard } from "~/components/catalog-card";
import { RichText } from "~/components/rich-text";
import {
  ContentDetail,
  DefinitionList,
  type DefinitionBlock,
} from "~/components/content-detail";
import { UserHandle } from "~/components/user-handle";
import {
  ArrowRightIcon,
  BookIcon,
  BotIcon,
  ChevronRightIcon,
  DownloadIcon,
  FlagIcon,
  HeartIcon,
  TagIcon,
  UserIcon,
  type IconProps,
} from "~/components/icons";
import { ReportDialog } from "~/components/report-dialog";
import { NotFoundPanel } from "~/pages/not-found";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Separator } from "~/components/ui/separator";
import { getInitials } from "~/components/layout/app-shell";
import { isAdminEmail } from "~/lib/admin";
import { useAuth } from "~/lib/auth";
import {
  CATALOG_META,
  findCatalogItem,
  getCatalog,
  type CatalogItem,
  type CatalogKind,
} from "~/lib/catalog";
import {
  fetchBot,
  fetchLorebook,
  openSession,
  type BotRecord,
  type LorebookRecord,
} from "~/lib/content";

import {
  BEHAVIOR_GROUPS,
  DEFAULT_BEHAVIOR,
  behaviorSchema,
  buildSystemPrompt,
} from "~/lib/behavior";
import { loadCatalogItems } from "~/lib/catalog-source";
import {
  downloadBotRecord,
  downloadLorebookRecord,
  resolvedEntries,
} from "~/lib/content-export";
import { loadPersonas, personas } from "~/lib/personas";
import { profilePreferences } from "~/lib/profile-preferences";
import {
  DEFAULT_LOREBOOK_SETTINGS,
  type LorebookEntry,
  type LorebookSettings,
} from "~/lib/schemas";
import { cn } from "~/lib/utils";
import { countTokens } from "~/lib/tokenizer";

const DETAIL_BASE: Record<CatalogKind, string> = {
  bots: "/bots",
  lorebooks: "/lorebooks",
  users: "/users",
  tags: "/tags",
};

const KIND_ICON: Record<CatalogKind, (props: IconProps) => JSX.Element> = {
  bots: BotIcon,
  lorebooks: BookIcon,
  users: UserIcon,
  tags: TagIcon,
};

const ACTION_LABEL: Record<CatalogKind, string> = {
  bots: "Start chat",
  lorebooks: "Use in a session",
  users: "Follow creator",
  tags: "Explore tag",
};

const ACTION_HREF: Record<CatalogKind, string> = {
  bots: "/my_sessions",
  lorebooks: "/my_sessions",
  users: "/users",
  tags: "/bots",
};

export interface EntityDetailProps {
  kind: CatalogKind;
  id: string;
  /** A preloaded item (e.g. from the content API); falls back to the catalog. */
  item?: CatalogItem;
  /** When set, shows an "Export file" action for this entity. */
  onExport?: () => void;
}

/** Shared detail layout for every catalog entity. */
export function EntityDetail(props: EntityDetailProps) {
  const auth = useAuth();
  const meta = () => CATALOG_META[props.kind];
  const isSelf = () => {
    if (props.kind !== "users") return false;
    const username = auth.user()?.username?.toLowerCase();
    return Boolean(username && username === props.id.toLowerCase());
  };
  const selfItem = createMemo<CatalogItem | undefined>(() => {
    if (!isSelf()) return undefined;
    const user = auth.user();
    if (!user) return undefined;
    return {
      id: user.username,
      title: user.displayName,
      description: profilePreferences().bio || "This is your public profile.",
      byline: `@${user.username}`,
      authorPlan: user.plan,
      tags: [],
      languages: [],
      meta: "Your account",
    };
  });
  const item = createMemo(
    () => props.item ?? findCatalogItem(props.kind, props.id) ?? selfItem(),
  );
  const [favorited, setFavorited] = createSignal(false);
  const [reportOpen, setReportOpen] = createSignal(false);
  const KindIcon = KIND_ICON[props.kind];

  createEffect(
    () => (isSelf() ? auth.user()?.email : undefined),
    (email) => {
      if (!email) return;
      void loadPersonas(email, true).catch(() => undefined);
    },
  );

  const joinedLabel = () => {
    if (!isSelf()) return "";
    const joinedAt = auth.user()?.joinedAt;
    if (!joinedAt) return "";
    const date = new Date(joinedAt);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, {
      month: "short",
      year: "numeric",
    });
  };

  const related = createMemo(() => {
    const current = item();
    return getCatalog(props.kind)
      .filter((entry) => entry.id !== current?.id)
      .slice(0, 3);
  });

  const creatorHandle = () => {
    const byline = item()?.byline ?? "";
    return byline.startsWith("@") ? byline.slice(1) : undefined;
  };
  const bylineContent = (nameClass?: string) => {
    const current = item();
    if (!current) return null;
    const handle = creatorHandle();
    if (handle) {
      return (
        <UserHandle
          username={handle}
          plan={current.authorPlan ?? (isSelf() ? auth.user()?.plan : null)}
          nameClass={nameClass}
        />
      );
    }
    return <span class={nameClass}>{current.byline}</span>;
  };

  const singular = () => meta().singular.toLowerCase();

  return (
    <Show
      when={item()}
      fallback={
        <NotFoundPanel
          title={`${meta().singular} not found`}
          description={`We couldn't find that ${singular()}. It may have been renamed or removed.`}
          backHref={DETAIL_BASE[props.kind]}
          backLabel={`Back to ${meta().title}`}
        />
      }
    >
      {(current) => (
        <div class="space-y-6">
          <div class="grid gap-6 lg:grid-cols-3">
            <div class="space-y-6 lg:col-span-2">
              <Card>
                <CardContent class="space-y-4">
                  <Show
                    when={props.kind === "users"}
                    fallback={
                      <div class="flex items-start gap-4">
                        <span class="bg-primary/10 text-primary grid size-12 shrink-0 place-items-center rounded-xl">
                          <KindIcon class="size-6" />
                        </span>
                        <div class="min-w-0 flex-1 space-y-1">
                          <div class="flex flex-wrap items-center gap-2">
                            <h1 class="text-2xl font-semibold tracking-tight">
                              {current().title}
                            </h1>
                            <Badge variant="outline">{meta().singular}</Badge>
                          </div>
                          <div class="text-muted-foreground text-sm">
                            {bylineContent()}
                          </div>
                        </div>
                      </div>
                    }
                  >
                    <div class="space-y-4">
                      <div class="flex items-center gap-3">
                        <Avatar class="size-14">
                          <Show when={isSelf() && auth.user()?.avatarUrl}>
                            {(src) => <AvatarImage src={src() ?? ""} alt="" />}
                          </Show>
                          <AvatarFallback>
                            {getInitials(current().title)}
                          </AvatarFallback>
                        </Avatar>
                        <div class="min-w-0 flex-1 space-y-0.5">
                          <h1 class="truncate text-xl font-semibold tracking-tight">
                            {isSelf()
                              ? (auth.user()?.displayName ?? current().title)
                              : current().title}
                          </h1>
                          <div class="text-muted-foreground truncate text-sm">
                            {bylineContent()}
                          </div>
                        </div>
                      </div>

                      <div class="flex flex-wrap gap-1.5">
                        <Show when={isSelf()}>
                          <Badge variant="secondary" class="capitalize">
                            {auth.user()?.plan ?? "free"} plan
                          </Badge>
                        </Show>
                        <Show when={joinedLabel()}>
                          <Badge variant="outline">Joined {joinedLabel()}</Badge>
                        </Show>
                        <Show when={!isSelf()}>
                          <Badge variant="outline">{meta().singular}</Badge>
                        </Show>
                      </div>

                      <Separator />

                      <dl class="space-y-2 text-sm">
                        <Show
                          when={isSelf()}
                          fallback={
                            <>
                              <div class="flex items-center justify-between gap-2">
                                <dt class="text-muted-foreground">Tags</dt>
                                <dd class="font-medium">
                                  {current().tags.length}
                                </dd>
                              </div>
                              <div class="flex items-center justify-between gap-2">
                                <dt class="text-muted-foreground">Languages</dt>
                                <dd class="font-medium">
                                  {current().languages.length}
                                </dd>
                              </div>
                              <div class="flex items-center justify-between gap-2">
                                <dt class="text-muted-foreground">Content</dt>
                                <dd class="font-medium">{current().meta}</dd>
                              </div>
                            </>
                          }
                        >
                          <div class="flex items-center justify-between gap-2">
                            <dt class="text-muted-foreground">Followed tags</dt>
                            <dd class="font-medium">
                              {profilePreferences().followedTags.length}
                            </dd>
                          </div>
                          <div class="flex items-center justify-between gap-2">
                            <dt class="text-muted-foreground">Blocked tags</dt>
                            <dd class="font-medium">
                              {profilePreferences().blockedTags.length}
                            </dd>
                          </div>
                          <div class="flex items-center justify-between gap-2">
                            <dt class="text-muted-foreground">Personas</dt>
                            <dd class="font-medium">{personas().length}</dd>
                          </div>
                        </Show>
                      </dl>
                    </div>
                  </Show>

                  <Show when={current().tags.length > 0}>
                    <div class="flex flex-wrap gap-1.5">
                      <For each={current().tags}>
                        {(tag) => (
                          <a href={`/tags/${encodeURIComponent(tag)}`}>
                            <Badge variant="secondary" class="font-normal hover:bg-secondary/80">
                              {tag}
                            </Badge>
                          </a>
                        )}
                      </For>
                    </div>
                  </Show>

                  <RichText
                    text={current().description}
                    class="text-sm leading-relaxed"
                  />

                  <div class="flex flex-col gap-2 sm:flex-row">
                    <a
                      href={ACTION_HREF[props.kind]}
                      class={cn(buttonVariants(), "w-full sm:w-auto")}
                    >
                      {ACTION_LABEL[props.kind]}
                      <ArrowRightIcon class="size-4" />
                    </a>
                    <Button
                      variant={favorited() ? "secondary" : "outline"}
                      class="w-full sm:w-auto"
                      aria-pressed={favorited() ? "true" : "false"}
                      onClick={() => setFavorited((value) => !value)}
                    >
                      <HeartIcon
                        class={cn("size-4", favorited() && "fill-current")}
                      />
                      {favorited() ? "Favorited" : "Add to favorites"}
                    </Button>
                    <Button
                      variant="outline"
                      class="w-full sm:w-auto"
                      onClick={() => setReportOpen(true)}
                    >
                      <FlagIcon class="size-4" />
                      Report
                    </Button>
                    <Show when={props.onExport}>
                      <Button
                        variant="outline"
                        class="w-full sm:w-auto"
                        onClick={() => props.onExport?.()}
                      >
                        <DownloadIcon class="size-4" />
                        Export file
                      </Button>
                    </Show>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle class="text-base">About this {singular()}</CardTitle>
                  <CardDescription>
                    Community-maintained and ready to use.
                  </CardDescription>
                </CardHeader>
                <CardContent class="space-y-3 text-sm leading-relaxed">
                  <p>
                    {current().title} is a community favorite in the{" "}
                    <span class="font-medium">{meta().title}</span> library. It works on
                    its own, or alongside any lorebook you already run.
                  </p>
                  <p class="text-muted-foreground">
                    Drop it into a session, tweak it to match your tone, and make
                    it yours. Everything here can be forked and edited from your
                    library.
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle class="text-base">Details</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl class="grid gap-3 text-sm sm:grid-cols-2">
                    <div class="flex justify-between gap-4 sm:block sm:space-y-1">
                      <dt class="text-muted-foreground">Type</dt>
                      <dd class="font-medium">{meta().singular}</dd>
                    </div>
                    <div class="flex justify-between gap-4 sm:block sm:space-y-1">
                      <dt class="text-muted-foreground">By</dt>
                      <dd class="font-medium">{bylineContent("font-medium")}</dd>
                    </div>
                    <div class="flex justify-between gap-4 sm:block sm:space-y-1">
                      <dt class="text-muted-foreground">Stats</dt>
                      <dd class="font-medium">{current().meta}</dd>
                    </div>
                    <div class="flex justify-between gap-4 sm:block sm:space-y-1">
                      <dt class="text-muted-foreground">Tags</dt>
                      <dd class="font-medium">
                        {current().tags.length || "—"}
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
            </div>

            <aside class="space-y-4">
              <Card>
                <CardHeader class="pb-0">
                  <CardTitle class="text-sm">At a glance</CardTitle>
                </CardHeader>
                <CardContent class="space-y-2 text-sm">
                  <div class="flex items-center justify-between">
                    <span class="text-muted-foreground">Popularity</span>
                    <span class="font-medium">{current().meta}</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-muted-foreground">Visibility</span>
                    <span class="font-medium">Public</span>
                  </div>
                  <div class="flex items-center justify-between">
                    <span class="text-muted-foreground">License</span>
                    <span class="font-medium">CC BY</span>
                  </div>
                </CardContent>
              </Card>

              <Show when={props.kind !== "tags"}>
                <Card>
                  <CardHeader class="pb-0">
                    <CardTitle class="text-sm">Creator</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <a
                      href={
                        creatorHandle()
                          ? `/users/${encodeURIComponent(creatorHandle()!)}`
                          : "/users"
                      }
                      class="hover:bg-muted flex items-center gap-3 rounded-lg p-2 transition-colors"
                    >
                      <Avatar size="sm">
                        <AvatarFallback>
                          {getInitials(current().byline.replace(/^@/, ""))}
                        </AvatarFallback>
                      </Avatar>
                      <div class="min-w-0 flex-1">
                        <div class="truncate text-sm font-medium">
                          {bylineContent("font-medium")}
                        </div>
                        <p class="text-muted-foreground text-xs">View profile</p>
                      </div>
                      <ChevronRightIcon class="text-muted-foreground size-4" />
                    </a>
                  </CardContent>
                </Card>
              </Show>
            </aside>
          </div>

          <Show when={related().length > 0}>
            <section class="space-y-4">
              <div class="flex items-end justify-between gap-4">
                <h2 class="font-semibold tracking-tight">Related {meta().title}</h2>
                <a
                  href={DETAIL_BASE[props.kind]}
                  class="text-muted-foreground hover:text-foreground text-sm"
                >
                  Browse all
                </a>
              </div>
              <div class="card-grid">
                <For each={related()}>
                  {(entry) => <CatalogCard item={entry} kind={props.kind} />}
                </For>
              </div>
            </section>
          </Show>

          <ReportDialog
            open={reportOpen()}
            onOpenChange={setReportOpen}
            targetType={
              props.kind === "bots"
                ? "bot"
                : props.kind === "lorebooks"
                  ? "lorebook"
                  : props.kind === "users"
                    ? "user"
                    : "tag"
            }
            targetId={props.id}
            targetName={current().title}
            targetLabel={singular()}
          />
        </div>
      )}
    </Show>
  );
}

interface BotDetail {
  slug: string;
  title: string;
  tagline: string;
  description: string;
  creatorNote: string;
  inChatName: string;
  avatarUrl: string | null;
  tags: string[];
  languages: string[];
  visibility: string;
  nsfw: boolean;
  byline: string;
  ownerUsername: string | null;
  ownerPlan?: import("~/lib/ink").InkTierId | null;
  anonymous: boolean;
  createdAt: number | null;
  updatedAt: number | null;
  scenario: string;
  greetings: BotRecord["greetings"];
  behavior: Record<string, string>;
  customInstruction: string;
  systemPrompt: string;
  sessions: number;
  messagesReceived: number;
  isOwner: boolean;
}

interface LorebookDetail {
  slug: string;
  title: string;
  summary: string;
  creatorNote: string;
  avatarUrl: string | null;
  tags: string[];
  languages: string[];
  visibility: string;
  nsfw: boolean;
  byline: string;
  ownerUsername: string | null;
  ownerPlan?: import("~/lib/ink").InkTierId | null;
  anonymous: boolean;
  createdAt: number | null;
  updatedAt: number | null;
  settings: LorebookSettings;
  entries: LorebookEntry[];
  isOwner: boolean;
}

function toMillis(value: string | number | null | undefined): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function handleFromByline(byline: string): string | null {
  return byline.startsWith("@") ? byline.slice(1) : null;
}

function botDetail(record: BotRecord): BotDetail {
  return {
    slug: record.slug,
    title: record.name,
    tagline: record.tagline ?? "",
    description: record.description ?? "",
    creatorNote: record.creatorNote ?? "",
    inChatName: record.inChatName ?? "",
    avatarUrl: record.avatarUrl,
    tags: record.tags ?? [],
    languages: record.languages?.length ? record.languages : ["English"],
    visibility: record.visibility,
    nsfw: record.nsfw,
    byline: record.byline,
    ownerUsername: record.ownerUsername ?? handleFromByline(record.byline),
    ownerPlan: record.ownerPlan ?? null,
    anonymous: record.anonymous,
    createdAt: toMillis(record.createdAt),
    updatedAt: toMillis(record.updatedAt),
    scenario: record.scenario ?? "",
    greetings: record.greetings ?? {},
    behavior: record.behavior ?? {},
    customInstruction: record.customInstruction ?? "",
    systemPrompt: record.systemPrompt ?? "",
    sessions: record.sessions ?? 0,
    messagesReceived: record.messagesReceived ?? 0,
    isOwner: Boolean(record.isOwner),
  };
}

function fixtureBotDetail(item: CatalogItem): BotDetail {
  return {
    slug: item.id,
    title: item.title,
    tagline: "",
    description: item.description,
    creatorNote: "",
    inChatName: "",
    avatarUrl: null,
    tags: item.tags,
    languages: item.languages,
    visibility: "public",
    nsfw: Boolean(item.nsfw),
    byline: item.byline,
    ownerUsername: handleFromByline(item.byline),
    ownerPlan: item.authorPlan ?? null,
    anonymous: false,
    createdAt: null,
    updatedAt: null,
    scenario: "",
    greetings: {},
    behavior: {},
    customInstruction: "",
    systemPrompt: "",
    sessions: 0,
    messagesReceived: 0,
    isOwner: false,
  };
}

function tokenMeta(text: string): string {
  return `${countTokens(text).toLocaleString()} token(s)`;
}

function botDefinitionBlocks(bot: BotDetail): DefinitionBlock[] {
  const blocks: DefinitionBlock[] = [];
  if (bot.description) {
    blocks.push({
      label: "Description",
      value: bot.description,
      meta: tokenMeta(bot.description),
    });
  }
  if (bot.scenario) {
    blocks.push({
      label: "Scenario",
      value: bot.scenario,
      meta: tokenMeta(bot.scenario),
    });
  }
  for (const [language, entry] of Object.entries(bot.greetings)) {
    entry.greetings.forEach((greeting, index) => {
      const name = greeting.label.trim() || `Greeting ${index + 1}`;
      blocks.push({
        label: `${language} · ${name}${index === entry.default ? " (default)" : ""}`,
        value: greeting.text,
        meta: tokenMeta(greeting.text),
      });
    });
  }
  const behaviorLines = BEHAVIOR_GROUPS.flatMap((group) => {
    const value = bot.behavior[group.id];
    const choice = group.choices.find((entry) => entry.value === value);
    return value && choice ? [`${group.label}: ${choice.label}`] : [];
  });
  if (behaviorLines.length > 0) {
    const behavior = behaviorLines.join("\n");
    blocks.push({
      label: "Behavior",
      value: behavior,
      meta: tokenMeta(behavior),
    });
  }
  if (bot.customInstruction) {
    blocks.push({
      label: "Custom instruction",
      value: bot.customInstruction,
      meta: tokenMeta(bot.customInstruction),
    });
  }
  if (bot.systemPrompt) {
    const parsed = behaviorSchema.safeParse(bot.behavior ?? {});
    const composed = buildSystemPrompt({
      description: bot.description,
      scenario: bot.scenario,
      behavior: parsed.success ? parsed.data : DEFAULT_BEHAVIOR,
      customInstruction: bot.customInstruction,
    });
    const value = composed || bot.systemPrompt;
    blocks.push({
      label: "System prompt",
      value,
      meta: tokenMeta(value),
    });
  }
  return blocks;
}

function botTokenCounts(bot: BotDetail): {
  totalTokens: number;
  permanentTokens: number;
} {
  const hasRecordData = Boolean(
    bot.systemPrompt ||
      bot.scenario ||
      Object.keys(bot.behavior ?? {}).length > 0,
  );
  const parsedBehavior = behaviorSchema.safeParse(bot.behavior ?? {});
  const permanentSource =
    bot.systemPrompt ||
    (hasRecordData
      ? buildSystemPrompt({
          description: bot.description,
          scenario: bot.scenario,
          behavior: parsedBehavior.success
            ? parsedBehavior.data
            : DEFAULT_BEHAVIOR,
          customInstruction: bot.customInstruction,
        })
      : "");
  const greetingText = Object.values(bot.greetings ?? {})
    .flatMap((entry) => entry.greetings.map((greeting) => greeting.text))
    .join("\n");
  const permanentTokens = countTokens(permanentSource);
  return {
    totalTokens:
      permanentTokens +
      countTokens(greetingText) +
      (hasRecordData ? 0 : countTokens(bot.description)),
    permanentTokens,
  };
}


function lorebookDetail(record: LorebookRecord): LorebookDetail {
  return {
    slug: record.slug,
    title: record.name,
    summary: record.summary ?? "",
    creatorNote: record.creatorNote ?? "",
    avatarUrl: record.avatarUrl,
    tags: record.tags ?? [],
    languages: record.languages?.length ? record.languages : ["English"],
    visibility: record.visibility,
    nsfw: record.nsfw,
    byline: record.byline,
    ownerUsername: record.ownerUsername ?? handleFromByline(record.byline),
    ownerPlan: record.ownerPlan ?? null,
    anonymous: record.anonymous,
    createdAt: toMillis(record.createdAt),
    updatedAt: toMillis(record.updatedAt),
    settings: record.settings ?? DEFAULT_LOREBOOK_SETTINGS,
    entries: resolvedEntries(record),
    isOwner: Boolean(record.isOwner),
  };
}

function fixtureLorebookDetail(item: CatalogItem): LorebookDetail {
  return {
    slug: item.id,
    title: item.title,
    summary: item.description,
    creatorNote: "",
    avatarUrl: null,
    tags: item.tags,
    languages: item.languages,
    visibility: "public",
    nsfw: Boolean(item.nsfw),
    byline: item.byline,
    ownerUsername: handleFromByline(item.byline),
    ownerPlan: item.authorPlan ?? null,
    anonymous: false,
    createdAt: null,
    updatedAt: null,
    settings: DEFAULT_LOREBOOK_SETTINGS,
    entries: [],
    isOwner: false,
  };
}

function lorebookTokens(entries: LorebookEntry[]): {
  totalTokens: number;
  permanentTokens: number;
} {
  let totalTokens = 0;
  let permanentTokens = 0;
  for (const entry of entries) {
    const tokens = countTokens(entry.content);
    totalTokens += tokens;
    if (entry.constant) permanentTokens += tokens;
  }
  return { totalTokens, permanentTokens };
}

function LorebookDefinitionPanel(props: { book: LorebookDetail }) {
  const settings = () => props.book.settings ?? DEFAULT_LOREBOOK_SETTINGS;
  return (
    <div class="space-y-4">
      <dl class="grid gap-2 text-xs sm:grid-cols-3">
        <div class="bg-muted/40 border-border rounded-lg border px-3 py-2">
          <dt class="text-muted-foreground">Scan depth</dt>
          <dd class="font-medium">{settings().scanDepth}</dd>
        </div>
        <div class="bg-muted/40 border-border rounded-lg border px-3 py-2">
          <dt class="text-muted-foreground">Token budget</dt>
          <dd class="font-medium">{settings().tokenBudget}</dd>
        </div>
        <div class="bg-muted/40 border-border rounded-lg border px-3 py-2">
          <dt class="text-muted-foreground">Recursive scanning</dt>
          <dd class="font-medium">{settings().recursive ? "On" : "Off"}</dd>
        </div>
      </dl>

      <Show
        when={props.book.entries.length > 0}
        fallback={<p class="text-muted-foreground">No entries yet.</p>}
      >
        <div class="space-y-3">
          <For each={props.book.entries}>
            {(entry, index) => (
              <div class="border-border bg-muted/30 space-y-1.5 rounded-lg border p-3">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-medium">
                    {index() + 1}. {entry.title}
                  </span>
                  <Show when={!entry.enabled}>
                    <Badge variant="outline">Disabled</Badge>
                  </Show>
                  <Show when={entry.constant}>
                    <Badge variant="secondary">Constant</Badge>
                  </Show>
                  <Show when={entry.selective}>
                    <Badge variant="secondary">Selective</Badge>
                  </Show>
                  <span class="text-muted-foreground ml-auto text-xs tabular-nums">
                    {countTokens(entry.content).toLocaleString()} token(s)
                  </span>
                </div>
                <Show when={entry.keywords.length > 0}>
                  <p class="text-muted-foreground text-xs">
                    Keywords: {entry.keywords.join(", ")}
                  </p>
                </Show>
                <Show when={entry.secondaryKeywords.length > 0}>
                  <p class="text-muted-foreground text-xs">
                    Secondary keywords: {entry.secondaryKeywords.join(", ")}
                  </p>
                </Show>
                <RichText text={entry.content} class="leading-relaxed" />
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}


async function loadRelated(
  kind: "bots" | "lorebooks",
  slug: string,
): Promise<CatalogItem[]> {
  try {
    const items = await loadCatalogItems(kind);
    return items.filter((item) => item.id !== slug).slice(0, 3);
  } catch {
    return [];
  }
}

export function BotDetailPage() {
  const params = useParams();
  const navigate = useNavigate();
  const auth = useAuth();
  const isAdmin = () => isAdminEmail(auth.user()?.email);
  const [opening, setOpening] = createSignal(false);

  const startChat = async (slug: string) => {
    if (opening()) return;
    if (!auth.isAuthenticated()) {
      navigate("/login");
      return;
    }
    setOpening(true);
    try {
      const { session } = await openSession(
        slug,
        profilePreferences().preferredLanguage || undefined,
      );
      navigate(`/sessions/${encodeURIComponent(session.id)}`);
    } catch {
      setOpening(false);
    }
  };

  const data = createMemo(async () => {
    const slug = params.bot_id ?? "";
    const relatedPromise = loadRelated("bots", slug);
    let fetched: BotRecord | null = null;
    try {
      fetched = await fetchBot(slug);
    } catch {
      fetched = null;
    }
    const record = fetched;
    const related = await relatedPromise;

    if (!record) {
      const fixture = findCatalogItem("bots", slug);
      if (!fixture) return null;
      const bot = fixtureBotDetail(fixture);
      return {
        bot,
        related: related.filter((item) => item.id !== fixture.id),
        onDownload: undefined as (() => void) | undefined,
      };
    }

    const bot = botDetail(record);
    return {
      bot,
      related: related.filter((item) => item.id !== bot.slug),
      onDownload: () => downloadBotRecord(record),
    };
  });

  return (
    <Loading fallback={<DetailLoading />}>
      <Show
        when={data()}
        fallback={
          <NotFoundPanel
            title="Bot not found"
            description="We couldn't find that bot. It may have been renamed or removed."
            backHref="/bots"
            backLabel="Back to Bots"
          />
        }
      >
        {(resolved) => {
          const view = () => resolved();
          const blocks = () => botDefinitionBlocks(view().bot);
          const totals = () => botTokenCounts(view().bot);
          return (
            <ContentDetail
              kind="bots"
              contentId={view().bot.slug}
              title={view().bot.title}
              tagline={view().bot.tagline}
              description={view().bot.description}
              creatorNote={view().bot.creatorNote}
              avatarUrl={view().bot.avatarUrl}
              tags={view().bot.tags}
              languages={view().bot.languages}
              visibility={view().bot.visibility}
              nsfw={view().bot.nsfw}
              byline={view().bot.byline}
              ownerUsername={view().bot.ownerUsername}
              ownerPlan={view().bot.ownerPlan ?? null}
              createdAt={view().bot.createdAt}
              updatedAt={view().bot.updatedAt}
              editHref={
                view().bot.isOwner
                  ? `/bots/${encodeURIComponent(view().bot.slug)}/edit`
                  : undefined
              }
              localizeHref={
                view().bot.isOwner
                  ? `/bots/${encodeURIComponent(view().bot.slug)}/localize`
                  : undefined
              }
              adminHref={
                isAdmin()
                  ? `/admin/bots/${encodeURIComponent(view().bot.slug)}`
                  : undefined
              }
              actionLabel={`Chat with ${view().bot.title}`}
              onAction={() => startChat(view().bot.slug)}
              actionBusy={opening()}
              onDownload={view().onDownload}
              definitions={<DefinitionList blocks={blocks()} />}
              totalTokens={totals().totalTokens}
              permanentTokens={totals().permanentTokens}
              sessions={view().bot.sessions}
              messagesReceived={view().bot.messagesReceived}
              related={view().related}
            />
          );
        }}
      </Show>
    </Loading>
  );
}

export function LorebookDetailPage() {
  const params = useParams();
  const auth = useAuth();
  const isAdmin = () => isAdminEmail(auth.user()?.email);
  const data = createMemo(async () => {
    const slug = params.lorebook_id ?? "";
    const relatedPromise = loadRelated("lorebooks", slug);
    let fetched: LorebookRecord | null = null;
    try {
      fetched = await fetchLorebook(slug);
    } catch {
      fetched = null;
    }
    const record = fetched;
    const related = await relatedPromise;

    if (!record) {
      const fixture = findCatalogItem("lorebooks", slug);
      if (!fixture) return null;
      const book = fixtureLorebookDetail(fixture);
      return {
        book,
        related: related.filter((item) => item.id !== fixture.id),
        onDownload: undefined as (() => void) | undefined,
      };
    }

    const book = lorebookDetail(record);
    return {
      book,
      related: related.filter((item) => item.id !== book.slug),
      onDownload: () => downloadLorebookRecord(record),
    };
  });

  return (
    <Loading fallback={<DetailLoading />}>
      <Show
        when={data()}
        fallback={
          <NotFoundPanel
            title="Lorebook not found"
            description="We couldn't find that lorebook. It may have been renamed or removed."
            backHref="/lorebooks"
            backLabel="Back to Lorebooks"
          />
        }
      >
        {(resolved) => {
          const view = () => resolved();
          const totals = () => lorebookTokens(view().book.entries);
          return (
            <ContentDetail
              kind="lorebooks"
              contentId={view().book.slug}
              title={view().book.title}
              tagline={view().book.summary}
              description=""
              creatorNote={view().book.creatorNote}
              avatarUrl={view().book.avatarUrl}
              tags={view().book.tags}
              languages={view().book.languages}
              visibility={view().book.visibility}
              nsfw={view().book.nsfw}
              byline={view().book.byline}
              ownerUsername={view().book.ownerUsername}
              ownerPlan={view().book.ownerPlan ?? null}
              createdAt={view().book.createdAt}
              updatedAt={view().book.updatedAt}
              editHref={
                view().book.isOwner
                  ? `/lorebooks/${encodeURIComponent(view().book.slug)}/edit`
                  : undefined
              }
              localizeHref={
                view().book.isOwner
                  ? `/lorebooks/${encodeURIComponent(view().book.slug)}/localize`
                  : undefined
              }
              adminHref={
                isAdmin()
                  ? `/admin/lorebooks/${encodeURIComponent(view().book.slug)}`
                  : undefined
              }
              actionHref="/my_sessions"
              actionLabel="Use in a session"
              onDownload={view().onDownload}
              definitions={<LorebookDefinitionPanel book={view().book} />}
              totalTokens={totals().totalTokens}
              permanentTokens={totals().permanentTokens}
              entries={view().book.entries.length}
              related={view().related}
            />
          );
        }}
      </Show>
    </Loading>
  );
}

function DetailLoading() {
  return (
    <p class="text-muted-foreground py-12 text-center text-sm">Loading…</p>
  );
}


export function TagDetailPage() {
  const params = useParams();
  return <EntityDetail kind="tags" id={params.tag_name ?? ""} />;
}
