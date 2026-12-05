import { For } from "solid-js";
import { type JSX } from "@solidjs/web";

import {
  BookIcon,
  BotIcon,
  ChevronRightIcon,
  SlidersIcon,
  TagIcon,
  UserIcon,
  type IconProps,
} from "~/components/icons";
import { Avatar, AvatarFallback } from "~/components/ui/avatar";
import { Badge } from "~/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { getInitials } from "~/components/layout/app-shell";
import type { CatalogItem, CatalogKind } from "~/lib/catalog";

const DETAIL_BASE: Record<CatalogKind, string> = {
  bots: "/bots",
  lorebooks: "/lorebooks",
  presets: "/presets",
  users: "/users",
  tags: "/tags",
};

const KIND_ICON: Record<CatalogKind, (props: IconProps) => JSX.Element> = {
  bots: BotIcon,
  lorebooks: BookIcon,
  presets: SlidersIcon,
  users: UserIcon,
  tags: TagIcon,
};

export interface CatalogCardProps {
  item: CatalogItem;
  kind: CatalogKind;
}

/** Card linking to a catalog item's detail page. */
export function CatalogCard(props: CatalogCardProps) {
  const href = () =>
    `${DETAIL_BASE[props.kind]}/${encodeURIComponent(props.item.id)}`;
  const KindIcon = KIND_ICON[props.kind];

  return (
    <a href={href()} class="group block h-full focus-visible:outline-none">
      <Card class="h-full transition-shadow group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-ring/50">
        <CardHeader>
          <div class="flex items-start gap-3">
            {props.kind === "users" ? (
              <Avatar>
                <AvatarFallback>{getInitials(props.item.title)}</AvatarFallback>
              </Avatar>
            ) : (
              <span class="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg">
                <KindIcon class="size-4" />
              </span>
            )}
            <div class="min-w-0 flex-1">
              <CardTitle class="truncate transition-colors group-hover:text-primary">
                {props.item.title}
              </CardTitle>
              <CardDescription class="truncate">
                {props.item.byline}
              </CardDescription>
            </div>
            <ChevronRightIcon class="text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
          </div>
        </CardHeader>

        <CardContent class="flex-1">
          <p class="text-muted-foreground line-clamp-2 text-sm">
            {props.item.description}
          </p>
        </CardContent>

        <CardFooter class="flex-wrap gap-2">
          <For each={props.item.tags.slice(0, 3)}>
            {(tag) => (
              <Badge variant="secondary" class="font-normal">
                {tag}
              </Badge>
            )}
          </For>
          <span class="text-muted-foreground ml-auto text-xs whitespace-nowrap">
            {props.item.meta}
          </span>
        </CardFooter>
      </Card>
    </a>
  );
}
