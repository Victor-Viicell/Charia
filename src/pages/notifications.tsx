import { For, Show, createMemo, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BellIcon,
  BookIcon,
  BotIcon,
  CheckIcon,
  CrownIcon,
  HeartIcon,
  MessageIcon,
  SparklesIcon,
  type IconProps,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { cn } from "~/lib/utils";

interface AppNotification {
  id: string;
  title: string;
  body: string;
  time: string;
  unread: boolean;
  href: string;
  icon: (props: IconProps) => JSX.Element;
}

const INITIAL: AppNotification[] = [
  {
    id: "n-1",
    title: "New lorebook entry in Aetheria Atlas",
    body: "Nova Quill added “The Storm Temples” to a world you follow.",
    time: "12 minutes ago",
    unread: true,
    href: "/lorebooks/aetheria-atlas",
    icon: BookIcon,
  },
  {
    id: "n-2",
    title: "The Hollow King was updated",
    body: "Grimoire revised the opening scene and added two tags.",
    time: "1 hour ago",
    unread: true,
    href: "/bots/the-hollow-king",
    icon: BotIcon,
  },
  {
    id: "n-3",
    title: "Your lorebook was featured",
    body: "Aetheria Atlas is on the trending shelf this week.",
    time: "3 hours ago",
    unread: true,
    href: "/lorebooks/aetheria-atlas",
    icon: SparklesIcon,
  },
  {
    id: "n-4",
    title: "Captain Vex replied in your session",
    body: "Pick up the conversation where you left off.",
    time: "Yesterday",
    unread: false,
    href: "/my_sessions",
    icon: MessageIcon,
  },
  {
    id: "n-5",
    title: "Someone favorited Lyra Starweaver",
    body: "Your bot just crossed 18k chats.",
    time: "2 days ago",
    unread: false,
    href: "/bots/lyra-starweaver",
    icon: HeartIcon,
  },
  {
    id: "n-6",
    title: "Your Plus plan renews soon",
    body: "Manage your subscription to change or cancel anytime.",
    time: "4 days ago",
    unread: false,
    href: "/subscription",
    icon: CrownIcon,
  },
];

export function NotificationsPage() {
  const [notifications, setNotifications] =
    createSignal<AppNotification[]>(INITIAL);

  const unreadCount = createMemo(
    () => notifications().filter((item) => item.unread).length,
  );

  const markAllRead = () => {
    setNotifications((items) => items.map((item) => ({ ...item, unread: false })));
  };

  const markRead = (id: string) => {
    setNotifications((items) =>
      items.map((item) => (item.id === id ? { ...item, unread: false } : item)),
    );
  };

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader
        title="Notifications"
        description="Updates from creators and activity on your library."
      >
        <Button
          variant="outline"
          size="sm"
          disabled={unreadCount() === 0}
          onClick={markAllRead}
        >
          <CheckIcon class="size-4" />
          Mark all read
        </Button>
      </PageHeader>

      <Show
        when={notifications().length > 0}
        fallback={
          <Card>
            <CardContent class="flex flex-col items-center gap-2 py-12 text-center">
              <BellIcon class="text-muted-foreground size-6" />
              <p class="font-medium">You're all caught up</p>
              <p class="text-muted-foreground text-sm">
                New activity will show up here.
              </p>
            </CardContent>
          </Card>
        }
      >
        <Card>
          <CardContent class="p-0">
            <div class="divide-y">
              <For
                each={notifications()}
                keyed={(notification) => notification.id}
              >
                {(notification) => {
                  const Icon = notification().icon;
                  return (
                    <a
                      href={notification().href}
                      onClick={() => markRead(notification().id)}
                      class={cn(
                        "hover:bg-muted/50 flex items-start gap-3 px-4 py-3 transition-colors",
                        notification().unread && "bg-primary/5",
                      )}
                    >
                      <span
                        class={cn(
                          "mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg",
                          notification().unread
                            ? "bg-primary/10 text-primary"
                            : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon class="size-4" />
                      </span>
                      <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-2">
                          <p class="truncate text-sm font-medium">
                            {notification().title}
                          </p>
                          <Show when={notification().unread}>
                            <span class="bg-primary size-1.5 shrink-0 rounded-full" />
                          </Show>
                        </div>
                        <p class="text-muted-foreground text-sm">
                          {notification().body}
                        </p>
                        <p class="text-muted-foreground mt-1 text-xs">
                          {notification().time}
                        </p>
                      </div>
                    </a>
                  );
                }}
              </For>
            </div>
          </CardContent>
        </Card>
      </Show>
    </div>
  );
}
