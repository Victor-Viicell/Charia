import { For, Show, createMemo, createSignal, onSettled } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BellIcon,
  CheckIcon,
  MessageIcon,
  UserPlusIcon,
  type IconProps,
} from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type NotificationItem,
} from "~/lib/content";
import { adjustUnreadCount, syncUnreadCount } from "~/lib/notifications";
import { cn } from "~/lib/utils";

const DAY = 24 * 60 * 60 * 1000;

function sinceLabel(timestamp: number): string {
  const days = Math.floor((Date.now() - timestamp) / DAY);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  }
  if (days < 365) {
    const months = Math.floor(days / 30);
    return `${months} month${months === 1 ? "" : "s"} ago`;
  }
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

interface NotificationView extends NotificationItem {
  title: string;
  body: string;
  href: string;
  icon: (props: IconProps) => JSX.Element;
}

function toView(item: NotificationItem): NotificationView {
  const actorName = item.actor?.displayName ?? "Someone";
  let title = "New activity on Charia";
  let body = item.preview;
  let icon: (props: IconProps) => JSX.Element = BellIcon;
  let href = "/notifications";

  if (item.type === "follow") {
    title = `${actorName} started following you`;
    body = "";
    icon = UserPlusIcon;
    href = item.actor
      ? `/users/${encodeURIComponent(item.actor.username)}`
      : "/users";
  } else if (item.type === "reply") {
    title = `${actorName} replied to your comment`;
    body = item.targetName
      ? `On ${item.targetName}${item.preview ? `: “${item.preview}”` : ""}`
      : item.preview;
    icon = MessageIcon;
    href = `/${item.targetType === "bot" ? "bots" : "lorebooks"}/${encodeURIComponent(item.targetId)}`;
  } else if (item.type === "comment") {
    title = `${actorName} commented on ${item.targetName || "your content"}`;
    body = item.preview;
    icon = MessageIcon;
    href = `/${item.targetType === "bot" ? "bots" : "lorebooks"}/${encodeURIComponent(item.targetId)}`;
  } else if (item.targetId) {
    href = `/${item.targetType === "bot" ? "bots" : "lorebooks"}/${encodeURIComponent(item.targetId)}`;
  }

  return { ...item, title, body, href, icon };
}

export function NotificationsPage() {
  const [notifications, setNotifications] = createSignal<NotificationView[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchNotifications();
      setNotifications(data.notifications.map(toView));
      syncUnreadCount(data.unreadCount);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load notifications.",
      );
    } finally {
      setLoading(false);
    }
  };

  onSettled(() => {
    void load();
  });

  const unreadCount = createMemo(
    () => notifications().filter((item) => item.unread).length,
  );

  const markAllRead = () => {
    setSaving(true);
    syncUnreadCount(0);
    setNotifications((items) =>
      items.map((item) => ({ ...item, unread: false, readAt: Date.now() })),
    );
    void markAllNotificationsRead()
      .catch(() => undefined)
      .finally(() => setSaving(false));
  };

  const markRead = (id: string) => {
    if (notifications().some((item) => item.id === id && item.unread)) {
      adjustUnreadCount(-1);
    }
    setNotifications((items) =>
      items.map((item) =>
        item.id === id ? { ...item, unread: false, readAt: Date.now() } : item,
      ),
    );
    void markNotificationRead(id).catch(() => undefined);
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
          disabled={unreadCount() === 0 || saving()}
          onClick={markAllRead}
        >
          <CheckIcon class="size-4" />
          Mark all read
        </Button>
      </PageHeader>

      <Show
        when={!loading()}
        fallback={
          <p class="text-muted-foreground py-12 text-center text-sm">
            Loading…
          </p>
        }
      >
        <Show
          when={!error()}
          fallback={
            <Card>
              <CardContent class="flex flex-col items-center gap-3 py-12 text-center">
                <p class="text-destructive text-sm">{error()}</p>
                <Button variant="outline" size="sm" onClick={() => void load()}>
                  Try again
                </Button>
              </CardContent>
            </Card>
          }
        >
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
                  <For each={notifications()}>
                    {(notification) => {
                      const Icon = notification.icon;
                      return (
                        <a
                          href={notification.href}
                          onClick={() => markRead(notification.id)}
                          class={cn(
                            "hover:bg-muted/50 flex items-start gap-3 px-4 py-3 transition-colors",
                            notification.unread && "bg-primary/5",
                          )}
                        >
                          <span
                            class={cn(
                              "mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg",
                              notification.unread
                                ? "bg-primary/10 text-primary"
                                : "bg-muted text-muted-foreground",
                            )}
                          >
                            <Icon class="size-4" />
                          </span>
                          <div class="min-w-0 flex-1">
                            <div class="flex items-center gap-2">
                              <p class="truncate text-sm font-medium">
                                {notification.title}
                              </p>
                              <Show when={notification.unread}>
                                <span class="bg-primary size-1.5 shrink-0 rounded-full" />
                              </Show>
                            </div>
                            <Show when={notification.body}>
                              <p class="text-muted-foreground text-sm">
                                {notification.body}
                              </p>
                            </Show>
                            <p class="text-muted-foreground mt-1 text-xs">
                              {sinceLabel(notification.createdAt)}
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
        </Show>
      </Show>
    </div>
  );
}
