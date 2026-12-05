import {
  For,
  Show,
  createSignal,
  type ParentComponent,
} from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BellIcon,
  BookIcon,
  BotIcon,
  CrownIcon,
  HeartIcon,
  HomeIcon,
  LogoutIcon,
  MenuIcon,
  MessageIcon,
  PlusIcon,
  SearchIcon,
  SlidersIcon,
  TagIcon,
  TrophyIcon,
  UserIcon,
  UsersIcon,
  XIcon,
  type IconProps,
} from "~/components/icons";
import { Brand } from "~/components/layout/brand";
import { ThemeSwitcher } from "~/components/theme-switcher";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useAuth } from "~/lib/auth";
import { cn } from "~/lib/utils";
import { useNavigate } from "@solidjs/router";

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
      { href: "/search", label: "Search", icon: SearchIcon },
      { href: "/leaderboard", label: "Leaderboard", icon: TrophyIcon },
    ],
  },
  {
    label: "Browse",
    items: [
      { href: "/bots", label: "Bots", icon: BotIcon },
      { href: "/lorebooks", label: "Lorebooks", icon: BookIcon },
      { href: "/presets", label: "Presets", icon: SlidersIcon },
      { href: "/users", label: "Users", icon: UsersIcon },
      { href: "/tags", label: "Tags", icon: TagIcon },
    ],
  },
  {
    label: "Create",
    items: [
      { href: "/create_bot", label: "Create bot", icon: PlusIcon },
      { href: "/create_lorebook", label: "Create lorebook", icon: PlusIcon },
    ],
  },
  {
    label: "Library",
    items: [
      { href: "/my_bots", label: "My bots", icon: BotIcon },
      { href: "/my_lorebooks", label: "My lorebooks", icon: BookIcon },
      { href: "/my_presets", label: "My presets", icon: SlidersIcon },
      { href: "/my_favorites", label: "Favorites", icon: HeartIcon },
      { href: "/my_sessions", label: "Sessions", icon: MessageIcon },
    ],
  },
  {
    label: "Account",
    items: [
      { href: "/notifications", label: "Notifications", icon: BellIcon, badge: "3" },
      { href: "/subscription", label: "Subscription", icon: CrownIcon },
      { href: "/profile", label: "Profile", icon: UserIcon },
    ],
  },
];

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
  return (
    <a href={props.item.href} class={SIDEBAR_LINK_CLASS} onClick={props.onNavigate}>
      <Icon class="size-4" />
      <span class="truncate">{props.item.label}</span>
      <Show when={props.item.badge}>
        {(badge) => (
          <Badge variant="secondary" class="ml-auto">
            {badge()}
          </Badge>
        )}
      </Show>
    </a>
  );
}

function SidebarContent(props: { onNavigate?: () => void }) {
  const auth = useAuth();
  const user = () => auth.user();

  return (
    <div class="flex h-full flex-col">
      <div class="flex h-14 items-center px-4" onClick={props.onNavigate}>
        <Brand />
      </div>

      <nav class="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        <For each={NAV_GROUPS}>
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

      <div class="space-y-3 border-t p-3">
        <ThemeSwitcher />
        <Show when={user()}>
          {(current) => (
            <div class="flex items-center gap-2">
              <Avatar size="sm">
                <AvatarFallback>{getInitials(current().displayName)}</AvatarFallback>
              </Avatar>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm font-medium">{current().displayName}</p>
                <p class="text-muted-foreground truncate text-xs">
                  @{current().username}
                </p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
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

function GlobalSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = createSignal("");

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const value = query().trim();
    navigate(value ? `/search?search=${encodeURIComponent(value)}` : "/search");
  };

  return (
    <form onSubmit={submit} class="relative w-full max-w-md" role="search">
      <SearchIcon class="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
      <Input
        value={query()}
        onValueChange={(value) => setQuery(value)}
        placeholder="Search Charia..."
        aria-label="Search Charia"
        class="pl-9"
      />
    </form>
  );
}

/** Persistent application shell with sidebar, search, and account controls. */
export const AppShell: ParentComponent = (props) => {
  const [menuOpen, setMenuOpen] = createSignal(false);
  const auth = useAuth();
  const user = () => auth.user();
  const closeMenu = () => setMenuOpen(false);

  return (
    <div class="bg-background flex min-h-screen">
      <aside class="bg-sidebar hidden w-64 shrink-0 border-r md:flex md:flex-col">
        <SidebarContent />
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <header class="bg-background/80 sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-3 backdrop-blur sm:gap-3 sm:px-4">
          <Button
            variant="ghost"
            size="icon-sm"
            class="md:hidden"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
          >
            <MenuIcon class="size-5" />
          </Button>

          <div class="min-w-0 flex-1">
            <GlobalSearch />
          </div>

          <a
            href="/notifications"
            aria-label="Notifications"
            class="hover:bg-muted text-muted-foreground hover:text-foreground relative grid size-8 place-items-center rounded-lg transition-colors"
          >
            <BellIcon class="size-4" />
            <span class="bg-destructive absolute top-1.5 right-1.5 size-1.5 rounded-full" />
          </a>

          <Show when={user()}>
            {(current) => (
              <a
                href="/profile"
                aria-label="Your profile"
                class="hover:bg-muted flex items-center gap-2 rounded-lg p-1 transition-colors"
              >
                <Avatar size="sm">
                  <AvatarFallback>{getInitials(current().displayName)}</AvatarFallback>
                </Avatar>
              </a>
            )}
          </Show>
        </header>

        <main class="flex-1 px-4 py-6 md:px-6 lg:px-8">
          <div class="mx-auto w-full max-w-6xl">{props.children}</div>
        </main>
      </div>

      <Show when={menuOpen()}>
        <div class="fixed inset-0 z-40 md:hidden">
          <div
            class="bg-background/60 absolute inset-0 backdrop-blur-sm"
            onClick={closeMenu}
          />
          <aside class="bg-sidebar absolute inset-y-0 left-0 w-72 border-r shadow-xl">
            <div class="flex justify-end p-2">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close navigation"
                onClick={closeMenu}
              >
                <XIcon class="size-5" />
              </Button>
            </div>
            <SidebarContent onNavigate={closeMenu} />
          </aside>
        </div>
      </Show>
    </div>
  );
};
