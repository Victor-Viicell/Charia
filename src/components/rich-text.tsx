import { createEffect, createMemo } from "solid-js";

import { renderRichText } from "~/lib/rich-text";
import { cn } from "~/lib/utils";

let scopeCounter = 0;

export interface RichTextProps {
  text: string;
  class?: string;
  /** Appends the blinking stream cursor to the end of the rendered content. */
  cursor?: boolean;
}

/**
 * Renders user-authored Markdown, sanitized HTML, and scoped `<style>` CSS.
 * Every instance gets its own scope attribute so author CSS stays contained.
 */
export function RichText(props: RichTextProps) {
  const scopeId = `rich-${(scopeCounter += 1)}`;
  let container: HTMLDivElement | undefined;

  const html = createMemo(() =>
    renderRichText(props.text ?? "", scopeId, { cursor: props.cursor }),
  );

  createEffect(
    () => html(),
    (value) => {
      if (container) container.innerHTML = value;
    },
  );

  return (
    <div
      ref={(element) => {
        container = element;
        container.innerHTML = html();
      }}
      class={cn("rich-text", props.class)}
      data-rich-scope={scopeId}
    />
  );
}
