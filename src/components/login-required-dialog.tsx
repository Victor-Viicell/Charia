import { useNavigate } from "@solidjs/router";

import { UserIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

export interface LoginRequiredDialogProps {
  /** Called when the visitor declines signing in. */
  onDismiss: () => void;
}

/** Modal shown when a signed-out visitor opens a members-only page. */
export function LoginRequiredDialog(props: LoginRequiredDialogProps) {
  const navigate = useNavigate();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.onDismiss();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
            <UserIcon class="size-5" />
          </span>
          <DialogTitle>Sign in to continue</DialogTitle>
          <DialogDescription>
            This page is only available to signed-in members. Sign in with
            Google, Discord, or GitHub to keep going.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={props.onDismiss}>
            Not now
          </Button>
          <Button onClick={() => navigate("/login")}>Sign in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
