import { countTokens } from "~/lib/tokenizer";
import { cn } from "~/lib/utils";

/** Small live token counter for a definition field. */
export function TokenHint(props: { text: string; class?: string }) {
  return (
    <span
      class={cn(
        "text-muted-foreground text-xs tabular-nums",
        props.class,
      )}
    >
      {countTokens(props.text).toLocaleString()} token(s)
    </span>
  );
}
