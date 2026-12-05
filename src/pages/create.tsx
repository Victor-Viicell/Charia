import { useNavigate } from "@solidjs/router";
import { Show, createSignal } from "solid-js";

import { BookIcon, BotIcon, PlusIcon } from "~/components/icons";
import { PageHeader } from "~/components/page-header";
import { TagField } from "~/components/tag-field";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { getAllTags } from "~/lib/catalog";

export interface CreatePageProps {
  kind: "bots" | "lorebooks";
}

const CONFIG = {
  bots: {
    title: "Create a bot",
    description:
      "Give your character a name, a voice, and a reason to talk back.",
    namePlaceholder: "e.g. Lyra Starweaver",
    bodyLabel: "Opening message",
    bodyPlaceholder:
      "Write the first thing your bot says when a session starts...",
    base: "/bots",
  },
  lorebooks: {
    title: "Create a lorebook",
    description:
      "Collect the people, places, and rules that keep your world consistent.",
    namePlaceholder: "e.g. Aetheria Atlas",
    bodyLabel: "First entry",
    bodyPlaceholder:
      "Describe a place, faction, or rule of your world...",
    base: "/lorebooks",
  },
} as const;

function slugify(value: string): string {
  return (
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "untitled"
  );
}

/** Shared create form for bots and lorebooks. */
export function CreatePage(props: CreatePageProps) {
  const config = CONFIG[props.kind];
  const navigate = useNavigate();

  const [name, setName] = createSignal("");
  const [summary, setSummary] = createSignal("");
  const [body, setBody] = createSignal("");
  const [tags, setTags] = createSignal<string[]>([]);
  const [visibility, setVisibility] = createSignal("public");
  const [error, setError] = createSignal<string | null>(null);

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!name().trim()) {
      setError("Give it a name before publishing.");
      return;
    }
    navigate(`${config.base}/${slugify(name())}`, { replace: true });
  };

  const Icon = props.kind === "bots" ? BotIcon : BookIcon;

  return (
    <div class="mx-auto max-w-3xl">
      <PageHeader title={config.title} description={config.description} />

      <form onSubmit={submit} class="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle class="flex items-center gap-2 text-base">
              <span class="bg-primary/10 text-primary grid size-8 place-items-center rounded-lg">
                <Icon class="size-4" />
              </span>
              Basics
            </CardTitle>
            <CardDescription>
              The details people see while browsing.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <div class="space-y-1.5">
              <label for="create-name" class="text-sm font-medium">
                Name
              </label>
              <Input
                id="create-name"
                value={name()}
                onValueChange={(value) => {
                  setName(value);
                  setError(null);
                }}
                placeholder={config.namePlaceholder}
              />
              <Show when={error()}>
                {(message) => (
                  <p class="text-destructive text-sm" role="alert">
                    {message()}
                  </p>
                )}
              </Show>
            </div>

            <div class="space-y-1.5">
              <label for="create-summary" class="text-sm font-medium">
                Short summary
              </label>
              <Input
                id="create-summary"
                value={summary()}
                onValueChange={(value) => setSummary(value)}
                placeholder="One sentence that sells it."
              />
            </div>

            <div class="space-y-1.5">
              <TagField
                id="create-tags"
                name="tags"
                label="Tags"
                value={tags()}
                onValueChange={(next) => setTags(next)}
                suggestions={getAllTags()}
                max={8}
                placeholder="Search or add tags…"
                description="Pick existing tags or create new ones. Up to 8."
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle class="text-base">Voice &amp; content</CardTitle>
            <CardDescription>
              Set the opening tone of your {props.kind === "bots" ? "character" : "world"}.
            </CardDescription>
          </CardHeader>
          <CardContent class="space-y-4">
            <div class="space-y-1.5">
              <label for="create-body" class="text-sm font-medium">
                {config.bodyLabel}
              </label>
              <textarea
                id="create-body"
                value={body()}
                onInput={(event) => setBody(event.currentTarget.value)}
                placeholder={config.bodyPlaceholder}
                rows={6}
                class="border-input bg-transparent placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3 dark:bg-input/30"
              />
            </div>

            <div class="space-y-1.5">
              <label for="create-visibility" class="text-sm font-medium">
                Visibility
              </label>
              <select
                id="create-visibility"
                value={visibility()}
                onChange={(event) => setVisibility(event.currentTarget.value)}
                class="border-input bg-transparent focus-visible:border-ring focus-visible:ring-ring/50 h-8 w-full rounded-lg border px-2.5 text-sm outline-none focus-visible:ring-3 dark:bg-input/30"
              >
                <option value="public">Public — anyone can discover it</option>
                <option value="unlisted">Unlisted — only people with the link</option>
                <option value="private">Private — only you</option>
              </select>
            </div>
          </CardContent>
          <CardFooter class="flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" class="w-full sm:w-auto">
              Save draft
            </Button>
            <Button type="submit" class="w-full sm:w-auto">
              <PlusIcon class="size-4" />
              Publish
            </Button>
          </CardFooter>
        </Card>
      </form>
    </div>
  );
}

export const CreateBotPage = () => <CreatePage kind="bots" />;
export const CreateLorebookPage = () => <CreatePage kind="lorebooks" />;
