import { useNavigate } from "@solidjs/router";

import { CrownIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

export interface UpgradeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
}

/** Upsell modal shown when a feature hits the current plan's limit. */
export function UpgradeDialog(props: UpgradeDialogProps) {
  const navigate = useNavigate();

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-md">
        <DialogHeader>
          <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
            <CrownIcon class="size-5" />
          </span>
          <DialogTitle>{props.title}</DialogTitle>
          <DialogDescription>{props.description}</DialogDescription>
        </DialogHeader>

        <div class="bg-muted/40 text-muted-foreground rounded-lg border px-3 py-2 text-xs">
          Paid plans raise every limit: deeper story memory, longer replies,
          automatic summaries, more personas, swipes and pinned memories, plus
          a larger, faster-refilling Ink Well.
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => props.onOpenChange(false)}
          >
            Not now
          </Button>
          <Button
            type="button"
            onClick={() => {
              props.onOpenChange(false);
              navigate("/subscription");
            }}
          >
            <CrownIcon class="size-4" />
            View plans
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
