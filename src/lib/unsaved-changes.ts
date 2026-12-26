import { useBeforeLeave, type BeforeLeaveEventArgs } from "@solidjs/router";
import { createEffect, createSignal, onCleanup } from "solid-js";

export interface UnsavedChangesGuard {
  /** True while the confirm dialog asking whether to leave is open. */
  open: () => boolean;
  /** Stay on the form and drop the pending navigation. */
  keepEditing: () => void;
  /** Discard the warning and continue the pending navigation. */
  leave: () => void;
}

/**
 * Warn before losing unsaved form changes. Closing or reloading the tab uses
 * the browser's native prompt; in-app navigation is held until the caller
 * confirms with a dialog.
 */
export function useUnsavedChangesGuard(
  dirty: () => boolean,
): UnsavedChangesGuard {
  const [open, setOpen] = createSignal(false);
  let pendingLeave: (() => void) | null = null;

  const beforeUnload = (event: BeforeUnloadEvent) => {
    event.preventDefault();
    event.returnValue = "";
  };
  let attached = false;
  createEffect(dirty, (isDirty) => {
    if (isDirty && !attached) {
      window.addEventListener("beforeunload", beforeUnload);
      attached = true;
    } else if (!isDirty && attached) {
      window.removeEventListener("beforeunload", beforeUnload);
      attached = false;
    }
  });
  onCleanup(() => {
    if (attached) window.removeEventListener("beforeunload", beforeUnload);
  });

  useBeforeLeave((event: BeforeLeaveEventArgs) => {
    if (event.defaultPrevented || !dirty()) return;
    event.preventDefault();
    pendingLeave = () => event.retry(true);
    setOpen(true);
  });

  return {
    open,
    keepEditing: () => {
      pendingLeave = null;
      setOpen(false);
    },
    leave: () => {
      const retry = pendingLeave;
      pendingLeave = null;
      setOpen(false);
      retry?.();
    },
  };
}
