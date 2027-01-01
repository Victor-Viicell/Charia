import { Show, createEffect, createSignal } from "solid-js";

import { DropdownSelect } from "~/components/dropdown-select";
import {
  LanguagesIcon,
  SettingsIcon,
  SunIcon,
  TrashIcon,
} from "~/components/icons";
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
  updateSession,
  type SessionDetail,
  type SessionSettings,
} from "~/lib/content";
import { THEMES, isThemeName, useTheme, type ThemeName } from "~/lib/theme";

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

/** Session-level preferences: theme, language, and archiving. */
export function SessionSettingsDialog(props: SessionSettingsDialogProps) {
  const activeTheme = useTheme();
  const [language, setLanguage] = createSignal("");
  const [themeChoice, setThemeChoice] = createSignal<ThemeName | "">("");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(
    () => ({
      open: props.open,
      settings: props.settings,
      languages: props.languages,
    }),
    ({ open, settings, languages }) => {
      if (!open) return;
      setLanguage(
        settings.language && languages.includes(settings.language)
          ? settings.language
          : (languages[0] ?? ""),
      );
      setThemeChoice(isThemeName(settings.theme) ? settings.theme : "");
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
          theme: themeChoice() || null,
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

          <div class="space-y-1.5">
            <DropdownSelect
              id="session-theme"
              label="Session theme"
              ariaLabel="Session theme"
              icon={<SunIcon class="text-muted-foreground size-4 shrink-0" />}
              value={themeChoice() || "default"}
              options={[
                {
                  id: "default",
                  label: `Account default (${activeTheme.current().label})`,
                },
                ...THEMES.map((flavor) => ({
                  id: flavor.name,
                  label: flavor.label,
                })),
              ]}
              onChange={(id) => {
                setThemeChoice(
                  id !== "default" && isThemeName(id) ? id : "",
                );
              }}
              class="w-full"
            />
            <p class="text-muted-foreground text-xs">
              Applies only while this conversation is open.
            </p>
          </div>

          <Show when={props.languages.length > 0}>
            <div class="space-y-1.5">
              <DropdownSelect
                id="session-language"
                label="Session language"
                ariaLabel="Session language"
                icon={
                  <LanguagesIcon class="text-muted-foreground size-4 shrink-0" />
                }
                value={language()}
                options={props.languages.map((option) => ({
                  id: option,
                  label: option,
                }))}
                onChange={(id) => {
                  if (id) setLanguage(id);
                }}
                class="w-full"
              />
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

          <DialogFooter class="items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between!">
            <Button
              type="button"
              variant="outline"
              size="sm"
              class="text-destructive hover:text-destructive w-full sm:w-auto"
              disabled={busy()}
              onClick={() => props.onArchive()}
            >
              <TrashIcon class="size-4" />
              Archive session
            </Button>
            <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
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
