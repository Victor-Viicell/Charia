import { Show, createEffect, createSignal } from "solid-js";

import { CheckIcon, KeyIcon, ResetIcon } from "~/components/icons";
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
import { Spinner } from "~/components/ui/spinner";
import {
  fetchSecrets,
  updateSecrets,
  type ProviderSecretStatus,
  type ProviderSecrets,
  type SecretProvider,
} from "~/lib/content";

export interface SessionSecretsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ProviderKeyCard(props: {
  id: string;
  label: string;
  href: string;
  hint: string;
  status: ProviderSecretStatus | undefined;
  value: string;
  onValueChange: (value: string) => void;
  disabled: boolean;
  onReset: () => void;
}) {
  const configured = () => props.status?.configured ?? false;
  const managed = () =>
    (props.status?.managed ?? false) && !(props.status?.last4 ?? "");

  return (
    <div class="border-border space-y-2 rounded-lg border p-3">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <span class="bg-muted text-muted-foreground grid size-7 place-items-center rounded-md">
            <KeyIcon class="size-3.5" />
          </span>
          <span class="text-sm font-medium">{props.label}</span>
        </div>
        <Show
          when={configured()}
          fallback={
            <span class="text-muted-foreground text-xs">Not set</span>
          }
        >
          <span class="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[11px] font-medium">
            {managed() ? "Included" : "Configured"}
          </span>
        </Show>
      </div>

      <Show
        when={configured()}
        fallback={
          <>
            <label class="sr-only" for={props.id}>
              {props.label} API key
            </label>
            <Input
              id={props.id}
              value={props.value}
              type="password"
              maxlength={400}
              autocomplete="off"
              spellcheck={false}
              disabled={props.disabled}
              placeholder="Paste your API key…"
              onValueChange={(value) => props.onValueChange(value)}
            />
            <p class="text-muted-foreground text-xs">
              {props.hint}{" "}
              <a
                href={props.href}
                target="_blank"
                rel="noreferrer"
                class="hover:text-foreground underline underline-offset-2"
              >
                Open {props.label} dashboard
              </a>
            </p>
          </>
        }
      >
        <Show
          when={!managed()}
          fallback={
            <div class="bg-muted/40 flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs">
              <CheckIcon class="text-emerald-500 size-3.5" />
              Provided by Charia
            </div>
          }
        >
          <div class="bg-muted/40 flex flex-wrap items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-xs">
            <span class="flex items-center gap-1.5">
              <CheckIcon class="text-emerald-500 size-3.5" />
              API key saved · ••••{props.status?.last4}
            </span>
            <button
              type="button"
              class="text-muted-foreground hover:text-foreground inline-flex cursor-pointer items-center gap-1 text-xs transition-colors disabled:pointer-events-none disabled:opacity-50"
              disabled={props.disabled}
              onClick={props.onReset}
            >
              <ResetIcon class="size-3.5" />
              Reset key
            </button>
          </div>
        </Show>
      </Show>
    </div>
  );
}

/** Stores the reader's own DeepSeek and OpenRouter API keys on their account. */
export function SessionSecretsDialog(props: SessionSecretsDialogProps) {
  const [status, setStatus] = createSignal<ProviderSecrets | null>(null);
  const [deepseek, setDeepseek] = createSignal("");
  const [openrouter, setOpenrouter] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  let seq = 0;

  createEffect(
    () => props.open,
    (open) => {
      if (!open) return;
      const run = ++seq;
      setDeepseek("");
      setOpenrouter("");
      setError(null);
      setLoading(true);
      void fetchSecrets()
        .then((loaded) => {
          if (run !== seq) return;
          setStatus(loaded);
        })
        .catch((caught) => {
          if (run !== seq) return;
          setError(
            caught instanceof Error
              ? caught.message
              : "Could not load your keys.",
          );
        })
        .finally(() => {
          if (run === seq) setLoading(false);
        });
    },
  );

  const resetKey = async (provider: SecretProvider) => {
    if (saving()) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateSecrets({ [provider]: null });
      setStatus(updated);
      if (provider === "deepseek") setDeepseek("");
      else setOpenrouter("");
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not reset the key.",
      );
    } finally {
      setSaving(false);
    }
  };

  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (saving() || loading()) return;

    const patch: { deepseek?: string; openrouter?: string } = {};
    const nextDeepseek = deepseek().trim();
    const nextOpenrouter = openrouter().trim();
    if (nextDeepseek) patch.deepseek = nextDeepseek;
    if (nextOpenrouter) patch.openrouter = nextOpenrouter;

    if (!patch.deepseek && !patch.openrouter) {
      props.onOpenChange(false);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const updated = await updateSecrets(patch);
      setStatus(updated);
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : "Could not save the keys.",
      );
    } finally {
      setSaving(false);
    }
  };

  const busy = () => loading() || saving();

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} class="space-y-4">
          <DialogHeader>
            <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
              <KeyIcon class="size-5" />
            </span>
            <DialogTitle>Secrets</DialogTitle>
            <DialogDescription>
              Charia manages AI provider access on the server. Your own API
              keys are optional and stay on your account.
            </DialogDescription>
          </DialogHeader>

          <Show
            when={!loading()}
            fallback={
              <div class="grid place-items-center py-8">
                <Spinner class="text-muted-foreground size-5" />
              </div>
            }
          >
            <div class="space-y-3">
              <ProviderKeyCard
                id="secret-deepseek"
                label="DeepSeek"
                href="https://platform.deepseek.com/api_keys"
                hint="Generate a key in the DeepSeek console."
                status={status()?.deepseek}
                value={deepseek()}
                onValueChange={setDeepseek}
                disabled={busy()}
                onReset={() => void resetKey("deepseek")}
              />
              <ProviderKeyCard
                id="secret-openrouter"
                label="OpenRouter"
                href="https://openrouter.ai/keys"
                hint="Generate a key in the OpenRouter console."
                status={status()?.openrouter}
                value={openrouter()}
                onValueChange={setOpenrouter}
                disabled={busy()}
                onReset={() => void resetKey("openrouter")}
              />
            </div>
          </Show>

          <Show when={error()}>
            {(message) => (
              <p class="text-destructive text-sm" role="alert">
                {message()}
              </p>
            )}
          </Show>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={saving()}
              onClick={() => props.onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={busy() || (!deepseek().trim() && !openrouter().trim())}
            >
              {saving() ? "Saving…" : "Save keys"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
