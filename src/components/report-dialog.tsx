import { For, Show, createEffect, createSignal } from "solid-js";

import { CheckIcon, FlagIcon } from "~/components/icons";
import { LabeledField } from "~/components/form-field";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { Textarea } from "~/components/ui/textarea";
import { useAuth } from "~/lib/auth";
import {
  REPORT_REASONS,
  submitReport,
  type ReportReason,
  type ReportTargetType,
} from "~/lib/reports";

export interface ReportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: ReportTargetType;
  targetId: string;
  /** Human-readable name of what is being reported. */
  targetName: string;
  /** Noun shown in the title, e.g. "bot", "lorebook", "user", "comment". */
  targetLabel: string;
}

/** Modal for reporting a bot, lorebook, user, tag, or comment to moderators. */
export function ReportDialog(props: ReportDialogProps) {
  const auth = useAuth();

  const [reason, setReason] = createSignal<ReportReason | null>(null);
  const [details, setDetails] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);
  const [submitted, setSubmitted] = createSignal(false);
  const [duplicate, setDuplicate] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  createEffect(
    () => props.open,
    () => {
      if (props.open) {
        setReason(null);
        setDetails("");
        setSubmitting(false);
        setSubmitted(false);
        setDuplicate(false);
        setError(null);
      }
    },
  );

  const submit = async () => {
    const chosen = reason();
    if (!chosen || submitting()) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitReport({
        targetType: props.targetType,
        targetId: props.targetId,
        reason: chosen,
        details: details().trim(),
      });
      setDuplicate(result.duplicate);
      setSubmitted(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send the report.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-md">
        <Show
          when={!submitted()}
          fallback={
            <>
              <DialogHeader>
                <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
                  <CheckIcon class="size-5" />
                </span>
                <DialogTitle>
                  {duplicate() ? "Already reported" : "Report submitted"}
                </DialogTitle>
                <DialogDescription>
                  <Show
                    when={duplicate()}
                    fallback={
                      <>
                        Thanks — our moderators will review{" "}
                        <span class="text-foreground font-medium">
                          {props.targetName}
                        </span>{" "}
                        and take action if it breaks the community guidelines.
                      </>
                    }
                  >
                    You already have an open report for{" "}
                    <span class="text-foreground font-medium">
                      {props.targetName}
                    </span>
                    . We'll review it soon.
                  </Show>
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" onClick={() => props.onOpenChange(false)}>
                  Done
                </Button>
              </DialogFooter>
            </>
          }
        >
          <DialogHeader>
            <span class="bg-destructive/10 text-destructive mb-1 grid size-10 place-items-center rounded-full">
              <FlagIcon class="size-5" />
            </span>
            <DialogTitle>Report {props.targetLabel}</DialogTitle>
            <DialogDescription>
              Tell us what's wrong with{" "}
              <span class="text-foreground font-medium">
                {props.targetName}
              </span>
              . Reports are confidential and reviewed by moderators.
            </DialogDescription>
          </DialogHeader>

          <Show
            when={auth.isAuthenticated()}
            fallback={
              <div class="space-y-3">
                <p class="text-muted-foreground text-sm">
                  Sign in so we can review your report and follow up.
                </p>
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => props.onOpenChange(false)}
                  >
                    Cancel
                  </Button>
                  <a href="/login" class={buttonVariants()}>
                    Sign in
                  </a>
                </DialogFooter>
              </div>
            }
          >
            <form
              class="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <div class="space-y-1.5">
                <p class="text-sm font-medium">Reason</p>
                <RadioGroup
                  value={reason()}
                  onValueChange={(value) =>
                    setReason(value as ReportReason | null)
                  }
                  class="gap-1"
                >
                  <For each={REPORT_REASONS}>
                    {(option) => (
                      <label class="hover:bg-muted/60 flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors">
                        <RadioGroupItem
                          value={option.id}
                          id={`report-reason-${option.id}`}
                        />
                        {option.label}
                      </label>
                    )}
                  </For>
                </RadioGroup>
              </div>

              <LabeledField
                id="report-details"
                label="Details (optional)"
                hint="Anything that helps moderators review this report."
              >
                <Textarea
                  id="report-details"
                  rows={3}
                  maxlength={1000}
                  value={details()}
                  onInput={(event) => setDetails(event.currentTarget.value)}
                  placeholder="Add context…"
                />
              </LabeledField>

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
                  onClick={() => props.onOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting() || !reason()}>
                  {submitting() ? "Sending…" : "Submit report"}
                </Button>
              </DialogFooter>
            </form>
          </Show>
        </Show>
      </DialogContent>
    </Dialog>
  );
}
