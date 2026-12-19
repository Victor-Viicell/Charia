import { useParams } from "@solidjs/router";
import { For, Loading, Show, createEffect, createMemo, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import { CatalogCard } from "~/components/catalog-card";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BookIcon,
  BotIcon,
  ChevronRightIcon,
  DownloadIcon,
  HeartIcon,
  TagIcon,
  UserIcon,
  type IconProps,
} from "~/components/icons";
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
  type BotRecord,
  type LorebookRecord,
} from "~/lib/content";
import { downloadBotFile } from "~/lib/bot-file";
import { downloadLorebookFile } from "~/lib/lorebook-file";
import { loadPersonas, personas } from "~/lib/personas";
import { profilePreferences } from "~/lib/profile-preferences";
import {
  DEFAULT_LOREBOOK_SETTINGS,
  botFormSchema,
  lorebookFormSchema,
} from "~/lib/schemas";
import { cn } from "~/lib/utils";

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
      tags: [],
      languages: [],
      meta: "Your account",
    };
  });
  const item = createMemo(
    () => props.item ?? findCatalogItem(props.kind, props.id) ?? selfItem(),
  );
  const [favorited, setFavorited] = createSignal(false);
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
          <a
            href={DETAIL_BASE[props.kind]}
            class="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm transition-colors"
          >
            <ArrowLeftIcon class="size-4" />
            Back to {meta().title}
          </a>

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
                          <p class="text-muted-foreground text-sm">
                            {current().byline}
                          </p>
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
                          <p class="text-muted-foreground truncate text-sm">
                            {current().byline}
                          </p>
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

                  <p class="text-sm leading-relaxed">{current().description}</p>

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
                      <dd class="font-medium">{current().byline}</dd>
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
                        <p class="truncate text-sm font-medium">
                          {current().byline}
                        </p>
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
              <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <For each={related()}>
                  {(entry) => <CatalogCard item={entry} kind={props.kind} />}
                </For>
              </div>
            </section>
          </Show>
        </div>
      )}
    </Show>
  );
}

export function BotDetailPage() {
  const params = useParams();
  let record: BotRecord | null = null;
  const item = createMemo(async () => {
    try {
      record = await fetchBot(params.bot_id ?? "");
      return botToItem(record);
    } catch {
      record = null;
      return findCatalogItem("bots", params.bot_id ?? "");
    }
  });

  const exportBot = () => {
    if (!record) return;
    const bot = record;
    const languages = bot.languages?.length
      ? bot.languages
      : Object.keys(bot.greetings ?? {}).length
        ? Object.keys(bot.greetings)
        : ["English"];
    const parsed = botFormSchema.safeParse({
      name: bot.name,
      tagline: bot.tagline,
      creatorNote: bot.creatorNote,
      inChatName: bot.inChatName,
      tags: bot.tags,
      languages,
      visibility: bot.visibility,
      anonymous: bot.anonymous,
      nsfw: bot.nsfw,
      description: bot.description,
      scenario: bot.scenario,
      greetings: bot.greetings,
      behavior: bot.behavior,
      customInstruction: bot.customInstruction,
    });
    if (parsed.success) downloadBotFile(parsed.data);
  };

  return (
    <Loading fallback={<DetailLoading />}>
      <Show
        when={item()}
        fallback={
          <NotFoundPanel
            title="Bot not found"
            description="We couldn't find that bot. It may have been renamed or removed."
            backHref="/bots"
            backLabel="Back to Bots"
          />
        }
      >
        {(resolved) => (
          <EntityDetail
            kind="bots"
            id={params.bot_id ?? ""}
            item={resolved()}
            onExport={exportBot}
          />
        )}
      </Show>
    </Loading>
  );
}

export function LorebookDetailPage() {
  const params = useParams();
  let record: LorebookRecord | null = null;
  const item = createMemo(async () => {
    try {
      record = await fetchLorebook(params.lorebook_id ?? "");
      return lorebookToItem(record);
    } catch {
      record = null;
      return findCatalogItem("lorebooks", params.lorebook_id ?? "");
    }
  });

  const exportLorebook = () => {
    if (!record) return;
    const book = record;
    const entries = book.entries?.length
      ? book.entries
      : book.body
        ? [
            {
              title: book.name,
              keywords: [] as string[],
              secondaryKeywords: [] as string[],
              content: book.body,
              enabled: true,
              insertionOrder: 10,
              caseSensitive: false,
              priority: 10,
              selective: false,
              selectiveLogic: "and" as const,
              constant: false,
              probability: 100,
            },
          ]
        : [];
    const parsed = lorebookFormSchema.safeParse({
      name: book.name,
      summary: book.summary,
      creatorNote: book.creatorNote,
      tags: book.tags,
      languages: book.languages?.length ? book.languages : ["English"],
      visibility: book.visibility,
      anonymous: book.anonymous,
      nsfw: book.nsfw,
      settings: book.settings ?? DEFAULT_LOREBOOK_SETTINGS,
      entries,
    });
    if (parsed.success) downloadLorebookFile(parsed.data);
  };

  return (
    <Loading fallback={<DetailLoading />}>
      <Show
        when={item()}
        fallback={
          <NotFoundPanel
            title="Lorebook not found"
            description="We couldn't find that lorebook. It may have been renamed or removed."
            backHref="/lorebooks"
            backLabel="Back to Lorebooks"
          />
        }
      >
        {(resolved) => (
          <EntityDetail
            kind="lorebooks"
            id={params.lorebook_id ?? ""}
            item={resolved()}
            onExport={exportLorebook}
          />
        )}
      </Show>
    </Loading>
  );
}

/** Map a stored bot onto the card/detail `CatalogItem` shape. */
function botToItem(bot: BotRecord): CatalogItem {
  return {
    id: bot.slug,
    title: bot.name,
    description: bot.description,
    byline: bot.byline,
    tags: bot.tags,
    languages: bot.languages?.length ? bot.languages : ["English"],
    meta: bot.nsfw ? "NSFW" : "New",
  };
}

/** Map a stored lorebook onto the `CatalogItem` shape. */
function lorebookToItem(book: LorebookRecord): CatalogItem {
  const firstEntry = book.entries?.[0]?.content ?? book.body ?? "";
  return {
    id: book.slug,
    title: book.name,
    description: book.summary || firstEntry.slice(0, 160),
    byline: book.byline,
    tags: book.tags,
    languages: book.languages?.length ? book.languages : ["English"],
    meta: book.nsfw
      ? "NSFW"
      : book.entryCount > 0
        ? `${book.entryCount} entries`
        : "New",
  };
}

function DetailLoading() {
  return (
    <p class="text-muted-foreground py-12 text-center text-sm">Loading…</p>
  );
}

export function UserDetailPage() {
  const params = useParams();
  return <EntityDetail kind="users" id={params.user_username ?? ""} />;
}

export function TagDetailPage() {
  const params = useParams();
  return <EntityDetail kind="tags" id={params.tag_name ?? ""} />;
}
