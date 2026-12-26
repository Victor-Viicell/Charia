import { Show, createEffect, createSignal } from "solid-js";
import { type JSX } from "@solidjs/web";

import { TrashIcon } from "~/components/icons";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: JSX.Element;
  /** Text on the confirm button. Defaults to "Delete". */
  confirmLabel?: string;
  /** Text shown while the action runs. Defaults to "Deleting…". */
  busyLabel?: string;
  cancelLabel?: string;
  /** Defaults to destructive styling. */
  variant?: "destructive" | "default";
  /** Icon shown in the header badge; defaults to a trash can. */
  icon?: JSX.Element;
  /** Runs the action. Errors thrown here are shown inside the dialog. */
  onConfirm: () => void | Promise<void>;
}

/**
 * Shared confirmation dialog for critical actions (deleting content, removing
 * avatars, etc.). Keeps the dialog open and shows an error if the action fails.
 */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const destructive = () => (props.variant ?? "destructive") === "destructive";

  createEffect(
    () => props.open,
    (open) => {
      if (open) setError(null);
    },
  );

  const confirm = async () => {
    if (busy()) return;
    setBusy(true);
    setError(null);
    try {
      await props.onConfirm();
      props.onOpenChange(false);
    } catch (caught) {
      setError(
        caught instanceof Error && caught.message
          ? caught.message
          : "Could not complete this action.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog
      open={props.open}
      onOpenChange={(open) => {
        if (!busy()) props.onOpenChange(open);
      }}
    >
      <AlertDialogContent class="sm:max-w-md">
        <div class="space-y-1.5">
          <span
            class={cn(
              "mb-2 grid size-10 place-items-center rounded-full",
              destructive()
                ? "bg-destructive/10 text-destructive"
                : "bg-primary/10 text-primary",
            )}
          >
            {props.icon ?? <TrashIcon class="size-5" />}
          </span>
          <AlertDialogTitle>{props.title}</AlertDialogTitle>
          <AlertDialogDescription>{props.description}</AlertDialogDescription>
        </div>

        <Show when={error()}>
          {(message) => (
            <p class="text-destructive text-sm" role="alert">
              {message()}
            </p>
          )}
        </Show>

        <AlertDialogFooter>
          <AlertDialogCancel type="button" disabled={busy()}>
            {props.cancelLabel ?? "Cancel"}
          </AlertDialogCancel>
          <Button
            type="button"
            variant={destructive() ? "destructive" : "default"}
            disabled={busy()}
            onClick={() => void confirm()}
          >
            {busy()
              ? (props.busyLabel ?? "Deleting…")
              : (props.confirmLabel ?? "Delete")}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
