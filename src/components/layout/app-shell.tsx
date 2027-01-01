import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onSettled,
  type ParentComponent,
} from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BellIcon,
  BookIcon,
  BotIcon,
  ChevronRightIcon,
  CrownIcon,
  FlagIcon,
  HeartIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  MessageIcon,
  PlusIcon,
  SlidersIcon,
  TagIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  type IconProps,
} from "~/components/icons";
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Brand } from "~/components/layout/brand";
import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { InkWellSidebar } from "~/components/ink-well";
import { SearchField } from "~/components/search-field";
import { UserHandle } from "~/components/user-handle";
import { useAuth } from "~/lib/auth";
import { isAdminEmail } from "~/lib/admin";
import { clearInkState, refreshInk } from "~/lib/ink-store";
import { isNavLinkActive } from "~/lib/nav";
import { refreshUnreadCount, unreadCount } from "~/lib/notifications";
import {
  CATALOG_KINDS,
  CATALOG_META,
  searchCatalog,
  type CatalogKind,
} from "~/lib/catalog";
import { cn } from "~/lib/utils";
import { useLocation, useNavigate } from "@solidjs/router";

type IconComponent = (props: IconProps) => JSX.Element;

interface NavItemDef {
  href: string;
  label: string;
  icon: IconComponent;
  badge?: string;
}

interface NavGroupDef {
  label: string;
  items: NavItemDef[];
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    label: "Discover",
    items: [
      { href: "/home", label: "Home", icon: HomeIcon },
      { href: "/leaderboard", label: "Leaderboard", icon: TrophyIcon },
    ],
  },
  {
    label: "Library",
    items: [
      { href: "/my_bots", label: "My bots", icon: BotIcon },
      { href: "/my_lorebooks", label: "My lorebooks", icon: BookIcon },
      { href: "/my_favorites", label: "Favorites", icon: HeartIcon },
      { href: "/my_sessions", label: "Sessions", icon: MessageIcon },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/notifications", label: "Notifications", icon: BellIcon },
      { href: "/subscription", label: "Subscription", icon: CrownIcon },
      { href: "/profile", label: "Profile", icon: UserIcon },
    ],
  },
];

const ADMIN_NAV_GROUP: NavGroupDef = {
  label: "Admin",
  items: [
    { href: "/admin/reports", label: "Reports", icon: FlagIcon },
    { href: "/admin/ink", label: "Ink Well test", icon: SlidersIcon },
  ],
};

const SIDEBAR_LINK_CLASS = cn(
  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors",
  "hover:bg-muted hover:text-foreground",
  "data-[active]:bg-secondary data-[active]:text-secondary-foreground",
  "focus-visible:ring-3 focus-visible:ring-ring/50 outline-none",
);

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

interface NavLinkProps {
  item: NavItemDef;
  onNavigate?: () => void;
}

function NavLink(props: NavLinkProps) {
  const Icon = props.item.icon;
  const location = useLocation();
  const active = () => isNavLinkActive(location.pathname, props.item.href);
  const badge = () => {
    if (props.item.href === "/notifications") {
      const count = unreadCount();
      return count > 0 ? String(count) : undefined;
    }
    return props.item.badge;
  };
  return (
    <a
      href={props.item.href}
      class={SIDEBAR_LINK_CLASS}
      data-active={active() ? "" : undefined}
      aria-current={active() ? "page" : undefined}
      onClick={() => props.onNavigate?.()}
    >
      <Icon class="size-4" />
      <span class="truncate">{props.item.label}</span>
      <Show when={badge()}>
        {(value) => (
          <Badge variant="secondary" class="ml-auto">
            {value()}
          </Badge>
        )}
      </Show>
    </a>
  );
}

function SidebarContent(props: { onNavigate?: () => void }) {
  const auth = useAuth();
  const user = () => auth.user();
  const groups = () =>
    isAdminEmail(user()?.email) ? [...NAV_GROUPS, ADMIN_NAV_GROUP] : NAV_GROUPS;

  return (
    <div class="flex h-full min-h-0 flex-col">
      <nav class="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pt-4 pb-4">
        <For each={groups()}>
          {(group) => (
            <div class="space-y-1">
              <p class="text-muted-foreground px-3 text-xs font-semibold tracking-wide uppercase">
                {group.label}
              </p>
              <For each={group.items}>
                {(item) => <NavLink item={item} onNavigate={props.onNavigate} />}
              </For>
            </div>
          )}
        </For>
      </nav>

      <div class="shrink-0 space-y-3 border-t p-3">
        <InkWellSidebar />
        <Show when={user()}>
          {(current) => (
            <div class="flex items-center gap-2">
              <a
                href="/profile"
                class="hover:bg-muted flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 transition-colors"
                onClick={() => props.onNavigate?.()}
              >
                <Avatar size="lg">
                  <Show when={current().avatarUrl}>
                    {(src) => <AvatarImage src={src()} alt="" />}
                  </Show>
                  <AvatarFallback>{getInitials(current().displayName)}</AvatarFallback>
                </Avatar>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm font-medium">{current().displayName}</p>
                  <UserHandle
                    username={current().username}
                    plan={current().plan}
                    class="text-muted-foreground max-w-full text-xs"
                  />
                </div>
              </a>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Sign out"
                onClick={() => auth.logout()}
              >
                <LogoutIcon class="size-4" />
              </Button>
            </div>
          )}
        </Show>
      </div>
    </div>
  );
}

const KIND_ICON: Record<CatalogKind, IconComponent> = {
  bots: BotIcon,
  lorebooks: BookIcon,
  users: UsersIcon,
  tags: TagIcon,
};

const KIND_ROUTE: Record<CatalogKind, string> = {
  bots: "/bots",
  lorebooks: "/lorebooks",
  users: "/users",
  tags: "/tags",
};

const SUGGESTIONS_PER_KIND = 3;

interface SearchSuggestion {
  kind: CatalogKind;
  href: string;
  title: string;
  /** True for a real item match; false for a "search this section" row. */
  isItem: boolean;
}

interface SectionShortcut {
  kind: CatalogKind;
  href: string;
  title: string;
}

const SECTION_SHORTCUTS: SectionShortcut[] = CATALOG_KINDS.map((kind) => ({
  kind,
  href: KIND_ROUTE[kind],
  title: CATALOG_META[kind].title,
}));

/** Roblox-style search with per-section suggestions. */
function GlobalSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [active, setActive] = createSignal(-1);
  let container: HTMLDivElement | undefined;

  const suggestions = createMemo<SearchSuggestion[]>(() => {
    const value = query().trim();
    if (!value) return [];
    const encoded = encodeURIComponent(value);
    return CATALOG_KINDS.flatMap((kind) => {
      const rows: SearchSuggestion[] = [
        // Always let the user search the raw query within this section.
        {
          kind,
          href: `${KIND_ROUTE[kind]}?search=${encoded}`,
          title: value,
          isItem: false,
        },
      ];
      const matches =
        kind === "bots"
          ? searchCatalog(kind, value).slice(0, SUGGESTIONS_PER_KIND)
          : [];
      rows.push(
        ...matches.map<SearchSuggestion>((item) => ({
          kind,
          href: `${KIND_ROUTE[kind]}/${item.id}`,
          title: item.title,
          isItem: true,
        })),
      );
      return rows;
    });
  });

  const isEmptyState = () => query().trim().length === 0;

  /** Rows currently rendered and keyboard-navigable. */
  const rows = createMemo(() =>
    isEmptyState()
      ? SECTION_SHORTCUTS.map((shortcut) => shortcut.href)
      : suggestions().map((suggestion) => suggestion.href),
  );

  const close = () => {
    setOpen(false);
    setActive(-1);
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const value = query().trim();
    if (!value) {
      close();
      return;
    }
    close();
    navigate(`/search?search=${encodeURIComponent(value)}`);
  };

  const go = (href: string) => {
    close();
    navigate(href);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const list = rows();
    if (event.key === "Escape") {
      close();
      return;
    }
    if (list.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % list.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index - 1 + list.length) % list.length);
      return;
    }
    if (event.key === "Enter" && active() >= 0) {
      const target = list[active()];
      if (target) {
        event.preventDefault();
        go(target);
      }
    }
  };

  return (
    <div
      ref={container}
      class="relative w-full"
      onFocusOut={(event) => {
        if (!container?.contains(event.relatedTarget as Node | null)) close();
      }}
    >
      <form onSubmit={submit} role="search">
        <SearchField
          id="global-search"
          value={query()}
          onValueChange={(value) => {
            setQuery(value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          label="Search"
          placeholder="Bots, lorebooks, creators…"
          shortcut="⌘K"
          ariaLabel="Search Charia"
          inputProps={{
            "aria-autocomplete": "list",
            get "aria-expanded"() {
              return open() ? "true" : "false";
            },
          }}
        />
      </form>

      <Show when={open() && isEmptyState()}>
        <div
          class="bg-popover text-popover-foreground absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-xl border py-1 shadow-lg"
          role="listbox"
          aria-label="Browse sections"
        >
          <p class="text-muted-foreground px-3 py-2 text-xs font-semibold tracking-wide uppercase">
            Browse
          </p>
          <For each={SECTION_SHORTCUTS}>
            {(shortcut, index) => {
              const Icon = KIND_ICON[shortcut.kind];
              return (
                <a
                  href={shortcut.href}
                  role="option"
                  aria-selected={index() === active() ? "true" : "false"}
                  class={cn(
                    "flex items-center gap-3 px-3 py-3 text-base font-medium transition-colors",
                    index() === active() ? "bg-muted" : "hover:bg-muted",
                  )}
                  onMouseEnter={() => setActive(index())}
                  onClick={() => close()}
                >
                  <Icon class="text-muted-foreground size-5 shrink-0" />
                  <span class="truncate">{shortcut.title}</span>
                  <ChevronRightIcon class="text-muted-foreground ml-auto size-5 shrink-0" />
                </a>
              );
            }}
          </For>
        </div>
      </Show>

      <Show when={open() && !isEmptyState() && suggestions().length > 0}>
        <div
          class="bg-popover text-popover-foreground absolute inset-x-0 top-full z-50 mt-2 max-h-[min(70vh,26rem)] overflow-y-auto rounded-xl border shadow-lg"
          role="listbox"
          aria-label="Search suggestions"
        >
          <For each={suggestions()}>
            {(suggestion, index) => {
              const Icon = KIND_ICON[suggestion.kind];
              return (
                <a
                  href={suggestion.href}
                  role="option"
                  aria-selected={index() === active() ? "true" : "false"}
                  class={cn(
                    "flex items-center gap-3 px-3 py-3 text-base transition-colors",
                    index() === active() ? "bg-muted" : "hover:bg-muted",
                  )}
                  onMouseEnter={() => setActive(index())}
                  onClick={() => close()}
                >
                  <Icon class="text-muted-foreground size-5 shrink-0" />
                  <span class="flex min-w-0 items-center gap-1">
                    <span
                      class={cn(
                        "truncate",
                        suggestion.isItem ? "font-medium" : "font-semibold",
                      )}
                    >
                      {suggestion.title}
                    </span>
                    <span class="text-muted-foreground shrink-0 text-sm">
                      in {CATALOG_META[suggestion.kind].title}
                    </span>
                  </span>
                </a>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}

/** Header "+" menu for creating new content. */
function CreateMenu() {
  const navigate = useNavigate();

  return (
    <DropdownMenu
      onAction={(value) => {
        if (value === "bot") navigate("/create_bot");
        else if (value === "lorebook") navigate("/create_lorebook");
      }}
    >
      <DropdownMenuTrigger
        render={(partProps) => (
          <Button
            {...partProps}
            variant="ghost"
            size="icon-lg"
            class="size-10"
            aria-label="Create"
          />
        )}
      >
        <PlusIcon class="size-6" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" class="w-56">
        <DropdownMenuItem value="bot">
          <BotIcon />
          Create bot
        </DropdownMenuItem>
        <DropdownMenuItem value="lorebook">
          <BookIcon />
          Create lorebook
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Persistent application shell with sidebar, search, and account controls. */
export interface AppShellProps {
  /** Skip the centered max-width wrapper while keeping the page padding. */
  fullWidth?: boolean;
}

export const AppShell: ParentComponent<AppShellProps> = (props) => {
  const SIDEBAR_ANIMATION_MS = 200;
  const DESKTOP_QUERY = "(min-width: 768px)";
  const initialDesktop =
    typeof window !== "undefined" && window.matchMedia(DESKTOP_QUERY).matches;
  const [isDesktop, setIsDesktop] = createSignal(initialDesktop);
  // Open by default on desktop, closed on mobile until the menu button opens it.
  const [menuOpen, setMenuOpen] = createSignal(initialDesktop);
  // Kept mounted through the exit animation, then removed.
  const [renderSidebar, setRenderSidebar] = createSignal(initialDesktop);
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  const auth = useAuth();
  const user = () => auth.user();
  const location = useLocation();

  onSettled(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const onChange = (event: MediaQueryList | MediaQueryListEvent) => {
      const desktop = event.matches;
      setIsDesktop(desktop);
      if (desktop) {
        if (closeTimer) {
          clearTimeout(closeTimer);
          closeTimer = undefined;
        }
        setRenderSidebar(true);
        setMenuOpen(true);
      } else {
        setMenuOpen(false);
        setRenderSidebar(false);
      }
    };
    setIsDesktop(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  });

  const openMenu = () => {
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = undefined;
    }
    setRenderSidebar(true);
    setMenuOpen(true);
  };

  const closeMenu = () => {
    setMenuOpen(false);
    closeTimer = setTimeout(() => {
      setRenderSidebar(false);
      closeTimer = undefined;
    }, SIDEBAR_ANIMATION_MS);
  };

  const toggleMenu = () => (menuOpen() ? closeMenu() : openMenu());

  // Navigating from the mobile drawer closes it, regardless of how the link was followed.
  let lastPathname: string | null = null;
  createEffect(
    () => {
      const pathname = location.pathname;
      const navigated = lastPathname !== null && pathname !== lastPathname;
      lastPathname = pathname;
      if (!navigated) return false;
      return !isDesktop() && menuOpen();
    },
    (shouldClose) => {
      if (shouldClose) closeMenu();
    },
  );

  // Keep the unread notification badge and Ink Well in sync while signed in.
  createEffect(
    () => {
      if (!auth.isAuthenticated()) return null;
      return location.pathname;
    },
    (pathname) => {
      if (pathname === null) {
        clearInkState();
        return;
      }
      void refreshUnreadCount();
      void refreshInk();
    },
  );

  if (typeof window !== "undefined") {
    const badgeTimer = window.setInterval(() => {
      if (auth.isAuthenticated()) void refreshUnreadCount();
    }, 60_000);
    onCleanup(() => window.clearInterval(badgeTimer));
  }

  // ⌘K / Ctrl+K focuses the global search field.
  const focusSearch = (event: KeyboardEvent) => {
    if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      document.getElementById("global-search")?.focus();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("keydown", focusSearch);
    onCleanup(() => window.removeEventListener("keydown", focusSearch));
  }

  onCleanup(() => {
    if (closeTimer) clearTimeout(closeTimer);
  });

  return (
    <div class="bg-background flex h-dvh flex-col overflow-hidden">
      <header class="bg-background/80 z-60 shrink-0 border-b backdrop-blur">
        <div class="flex h-14 items-center gap-1.5 px-3 sm:px-4">
          <Button
            variant="ghost"
            size="icon-lg"
            class="size-10"
            aria-label={menuOpen() ? "Close navigation" : "Open navigation"}
            aria-expanded={menuOpen() ? "true" : "false"}
            onClick={toggleMenu}
          >
            <MenuIcon class="size-6" />
          </Button>

          <Brand />

          <div class="hidden min-w-0 flex-1 justify-center px-2 md:flex">
            <div class="w-full max-w-2xl">
              <GlobalSearch />
            </div>
          </div>

          <div class="flex-1 md:hidden" />

          <CreateMenu />

          <a
            href="/notifications"
            aria-label={
              unreadCount() > 0
                ? `Notifications, ${unreadCount()} unread`
                : "Notifications"
            }
            class="hover:bg-muted text-muted-foreground hover:text-foreground relative grid size-10 place-items-center rounded-lg transition-colors"
          >
            <BellIcon class="size-6" />
            <Show when={unreadCount() > 0}>
              <span class="bg-destructive absolute top-1.5 right-1.5 size-1.5 rounded-full" />
            </Show>
          </a>

          <Show when={user()}>
            {(current) => (
              <a
                href="/profile"
                aria-label="Your profile"
                class="hover:bg-muted flex items-center gap-2 rounded-lg p-1 transition-colors"
              >
                <Avatar class="size-10">
                  <Show when={current().avatarUrl}>
                    {(src) => <AvatarImage src={src()} alt="" />}
                  </Show>
                  <AvatarFallback>{getInitials(current().displayName)}</AvatarFallback>
                </Avatar>
              </a>
            )}
          </Show>
        </div>

        <div class="px-3 pb-2 sm:px-4 md:hidden">
          <GlobalSearch />
        </div>
      </header>

      <div class="relative flex min-h-0 flex-1">
        <Show when={isDesktop() || renderSidebar()}>
          <Show when={!isDesktop()}>
            <div
              class={cn(
                "bg-background/60 absolute inset-0 z-40 backdrop-blur-sm duration-200",
                menuOpen()
                  ? "animate-in fade-in-0"
                  : "animate-out fade-out-0 fill-mode-forwards",
              )}
              onClick={closeMenu}
            />
          </Show>
          <aside
            aria-hidden={isDesktop() && !menuOpen() ? "true" : undefined}
            class={cn(
              "bg-sidebar flex flex-col overflow-hidden border-r",
              isDesktop()
                ? cn(
                    "relative z-10 h-full w-72 shrink-0 transition-[width] duration-200 ease-out",
                    !menuOpen() && "pointer-events-none w-0 border-r-0",
                  )
                : cn(
                    "absolute inset-y-0 left-0 z-50 w-72 max-w-[calc(100%-3rem)] shadow-xl duration-200",
                    menuOpen()
                      ? "animate-in slide-in-from-left"
                      : "animate-out slide-out-to-left fill-mode-forwards",
                  ),
            )}
          >
            <div class="flex h-full w-72 max-w-full flex-col">
              <SidebarContent
                onNavigate={() => {
                  if (!isDesktop()) closeMenu();
                }}
              />
            </div>
          </aside>
        </Show>

        <main class="min-w-0 flex-1 overflow-y-auto px-4 py-6 md:px-6 lg:px-8">
          <div
            class={cn(
              "app-content-container w-full",
              !props.fullWidth && "mx-auto max-w-6xl",
            )}
          >
            {props.children}
          </div>
        </main>
      </div>
    </div>
  );
};
