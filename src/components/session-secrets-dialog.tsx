import { For, Show, createEffect, createSignal } from "solid-js";

import { KeyIcon, ResetIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import {
  BYOK_DEFAULT_CONTEXT,
  BYOK_DEFAULT_TOKENS,
  BYOK_DEFAULT_USE_OWN_KEY,
  BYOK_MAX_CONTEXT,
  BYOK_MAX_TOKENS,
  byokSettings,
  clearByok,
  loadByok,
  saveByok,
  type ByokProvider,
  type ByokSettings,
} from "~/lib/byok";
import { fetchSecrets, type ProviderSecrets } from "~/lib/content";

export interface SessionSecretsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const PROVIDERS: Array<{ id: ByokProvider; label: string; hint: string }> = [
  { id: "deepseek", label: "DeepSeek", hint: "platform.deepseek.com" },
  { id: "openrouter", label: "OpenRouter", hint: "openrouter.ai" },
];

function last4(key: string): string {
  return key.trim().slice(-4);
}

function formatTokens(value: number): string {
  return value.toLocaleString("en-US");
}

/** Manage device-local BYOK keys (Stronghold on Tauri) and show provider status. */
export function SessionSecretsDialog(props: SessionSecretsDialogProps) {
  const [status, setStatus] = createSignal<ProviderSecrets | null>(null);
  const [existing, setExisting] = createSignal<ByokSettings | null>(null);
  const [provider, setProvider] = createSignal<ByokProvider>("deepseek");
  const [keyInput, setKeyInput] = createSignal("");
  const [maxContext, setMaxContext] = createSignal(BYOK_DEFAULT_CONTEXT);
  const [maxTokens, setMaxTokens] = createSignal(BYOK_DEFAULT_TOKENS);
  const [useOwnKey, setUseOwnKey] = createSignal(BYOK_DEFAULT_USE_OWN_KEY);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let seq = 0;

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return;
      const run = ++seq;
      setKeyInput("");
      setError(null);
      void fetchSecrets()
        .then((loaded) => {
          if (run === seq) setStatus(loaded);
        })
        .catch(() => {
          if (run === seq) setStatus(null);
        });
      void loadByok().then((loaded) => {
        if (run !== seq) return;
        setExisting(loaded);
        if (loaded) {
          setProvider(loaded.provider);
          setMaxContext(loaded.maxContext);
          setMaxTokens(loaded.maxTokens);
          setUseOwnKey(loaded.useOwnKey);
        } else {
          setProvider("deepseek");
          setMaxContext(BYOK_DEFAULT_CONTEXT);
          setMaxTokens(BYOK_DEFAULT_TOKENS);
          setUseOwnKey(BYOK_DEFAULT_USE_OWN_KEY);
        }
      });
    },
  );

  const platformIncluded = () =>
    Boolean(status()?.deepseek.configured || status()?.openrouter.configured);

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving()) return;
    const saved = existing() ?? byokSettings();
    const key = keyInput().trim() || saved?.key || "";
    if (!key) {
      setError("Paste an API key to enable BYOK.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await saveByok({
        provider: provider(),
        key,
        maxContext: maxContext(),
        maxTokens: maxTokens(),
        useOwnKey: useOwnKey(),
      });
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not save the key on this device.",
      );
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    if (saving()) return;
    setSaving(true);
    setError(null);
    try {
      await clearByok();
      setExisting(null);
      setKeyInput("");
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not remove the key.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} class="space-y-4">
          <DialogHeader>
            <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
              <KeyIcon class="size-5" />
            </span>
            <DialogTitle>AI Keys</DialogTitle>
            <DialogDescription>
              Charia's providers are included. Add your own key to use your own
              quota with higher context and reply limits, and switch between
              your key and your plan whenever you like. Keys stay on this
              device and are never saved on our servers.
            </DialogDescription>
          </DialogHeader>

          <div class="space-y-2 rounded-lg border p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm font-medium">Bring your own key</span>
              <Show
                when={existing()}
                fallback={
                  <span class="text-muted-foreground text-xs">Off</span>
                }
              >
                {(saved) => (
                  <span class="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[11px] font-medium">
                    {saved().useOwnKey ? "Active" : "Saved"} · ••••
                    {last4(saved().key)}
                  </span>
                )}
              </Show>
            </div>

            <div class="bg-muted flex gap-1 rounded-lg p-1">
              <For each={PROVIDERS}>
                {(item) => {
                  const active = () => provider() === item.id;
                  return (
                    <button
                      type="button"
                      aria-pressed={active() ? "true" : "false"}
                      class={
                        active()
                          ? "bg-background text-foreground flex-1 rounded-md px-3 py-1.5 text-sm font-medium shadow-sm"
                          : "text-muted-foreground hover:text-foreground flex-1 rounded-md px-3 py-1.5 text-sm font-medium"
                      }
                      onClick={() => setProvider(item.id)}
                    >
                      {item.label}
                    </button>
                  );
                }}
              </For>
            </div>

            <label class="sr-only" for="byok-api-key">
              BYOK API key
            </label>
            <Input
              id="byok-api-key"
              value={keyInput()}
              type="password"
              maxlength={400}
              autocomplete="off"
              spellcheck={false}
              placeholder={
                existing()
                  ? "Paste a new key to replace the saved one…"
                  : "Paste your API key…"
              }
              onValueChange={(value) => setKeyInput(value)}
            />

            <div class="flex items-center justify-between gap-4 rounded-md border p-3">
              <div class="space-y-0.5">
                <p class="text-sm font-medium">Use my own key</p>
                <p class="text-muted-foreground text-xs">
                  On: replies use your key and spend no Ink. Off: replies use
                  Charia's provider and your plan's Ink drops; your key stays
                  saved for later.
                </p>
              </div>
              <Switch
                aria-label="Use my own key"
                checked={useOwnKey()}
                onCheckedChange={(checked) => setUseOwnKey(checked)}
              />
            </div>

            <Show when={!useOwnKey() && status() !== null && !platformIncluded()}>
              <p class="text-destructive text-xs" role="alert">
                Charia's hosted provider isn't configured on this server, so
                replies need your own key.
              </p>
            </Show>

            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs">
                <label for="byok-context">Context window</label>
                <span class="text-muted-foreground tabular-nums">
                  {formatTokens(maxContext())} tokens
                </span>
              </div>
              <input
                id="byok-context"
                type="range"
                min={4096}
                max={BYOK_MAX_CONTEXT}
                step={4096}
                value={maxContext()}
                class="accent-primary w-full"
                onInput={(event) =>
                  setMaxContext(Number(event.currentTarget.value))
                }
              />
            </div>

            <div class="space-y-1">
              <div class="flex items-center justify-between text-xs">
                <label for="byok-reply">Reply length</label>
                <span class="text-muted-foreground tabular-nums">
                  {formatTokens(maxTokens())} tokens
                </span>
              </div>
              <input
                id="byok-reply"
                type="range"
                min={256}
                max={BYOK_MAX_TOKENS}
                step={128}
                value={maxTokens()}
                class="accent-primary w-full"
                onInput={(event) =>
                  setMaxTokens(Number(event.currentTarget.value))
                }
              />
            </div>

            <p class="text-muted-foreground text-xs">
              With your key enabled, replies use it and spend no Ink. With it
              off, your plan's Ink drops are used. Personas, swipes, and pins
              still follow your plan.
            </p>
          </div>

          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <DialogFooter>
            <Show when={existing()}>
              <Button
                type="button"
                variant="outline"
                disabled={saving()}
                onClick={() => void clear()}
              >
                <ResetIcon class="size-4" />
                Remove key
              </Button>
            </Show>
            <Button
              type="button"
              variant="outline"
              disabled={saving()}
              onClick={() => props.onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving()}>
              {saving() ? "Saving…" : "Save on this device"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
