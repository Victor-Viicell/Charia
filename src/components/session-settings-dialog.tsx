import { For, Show, createEffect, createSignal } from "solid-js";

import { SettingsIcon, TrashIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import {
  NativeSelect,
  NativeSelectOption,
} from "~/components/ui/native-select";
import {
  updateSession,
  type SessionDetail,
  type SessionSettings,
} from "~/lib/content";

export interface SessionSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: string;
  settings: SessionSettings;
  /** Languages the session's bot snapshot has greetings for. */
  languages: string[];
  onUpdated: (session: SessionDetail) => void;
  onArchive: () => void;
}

/** Session-level preferences: language and archiving. */
export function SessionSettingsDialog(props: SessionSettingsDialogProps) {
  const [language, setLanguage] = createSignal("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return;
      setLanguage(
        props.settings.language && props.languages.includes(props.settings.language)
          ? props.settings.language
          : (props.languages[0] ?? ""),
      );
      setError(null);
    },
  );

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateSession(props.sessionId, {
        settings: {
          language: language() || undefined,
        },
      });
      props.onUpdated(updated);
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save the session settings.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-md">
        <form onSubmit={submit} class="space-y-4">
          <DialogHeader>
            <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
              <SettingsIcon class="size-5" />
            </span>
            <DialogTitle>Session settings</DialogTitle>
            <DialogDescription>
              Preferences for this conversation only. The bot's own definitions
              live in Bot settings.
            </DialogDescription>
          </DialogHeader>

          <Show when={props.languages.length > 0}>
            <div class="space-y-1.5">
              <label class="text-sm font-medium" for="session-language">
                Session language
              </label>
              <NativeSelect
                id="session-language"
                class="w-full"
                value={language()}
                onChange={(event) => setLanguage(event.currentTarget.value)}
              >
                <For each={props.languages}>
                  {(option) => (
                    <NativeSelectOption value={option}>
                      {option}
                    </NativeSelectOption>
                  )}
                </For>
              </NativeSelect>
              <p class="text-muted-foreground text-xs">
                Greetings and the opening branch use this language when the bot
                has it. Existing conversations stay in the tree.
              </p>
            </div>
          </Show>

          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <DialogFooter class="sm:flex-wrap sm:justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="text-destructive hover:text-destructive"
              disabled={busy()}
              onClick={() => props.onArchive()}
            >
              <TrashIcon class="size-4" />
              Archive session
            </Button>
            <div class="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy()}
                onClick={() => props.onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy()}>
                {busy() ? "Saving…" : "Save settings"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
