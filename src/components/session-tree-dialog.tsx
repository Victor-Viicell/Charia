import { For, Show, createEffect, createMemo, createSignal } from "solid-js";

import { ChevronRightIcon, GitBranchIcon, UserIcon } from "~/components/icons";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import type { SessionMessage } from "~/lib/content";
import {
  activePathOf,
  buildMessageTree,
  type MessageTreeNode,
} from "~/lib/session-tree";
import { cn } from "~/lib/utils";

const NODE = 44;
const SLOT = 76;
const LEVEL = 88;
const PAD = 36;
const STEM = 44;

interface LayoutNode {
  message: SessionMessage;
  /** Center coordinates. */
  x: number;
  y: number;
  children: LayoutNode[];
}

interface TreeLayout {
  roots: LayoutNode[];
  nodes: LayoutNode[];
  edges: { from: LayoutNode; to: LayoutNode }[];
  start: { x: number; y: number } | null;
  width: number;
  height: number;
}

function toLayoutNode(node: MessageTreeNode): LayoutNode {
  return {
    message: node.message,
    x: 0,
    y: 0,
    children: node.children.map(toLayoutNode),
  };
}

function edgePath(x1: number, y1: number, x2: number, y2: number): string {
  const mid = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`;
}

function computeLayout(messages: SessionMessage[]): TreeLayout {
  const roots = buildMessageTree(messages).map(toLayoutNode);
  if (roots.length === 0) {
    return { roots, nodes: [], edges: [], start: null, width: 0, height: 0 };
  }

  let slot = 0;
  const rootY = PAD + NODE / 2 + STEM;

  const place = (node: LayoutNode, depth: number) => {
    if (node.children.length === 0) {
      node.x = PAD + NODE / 2 + slot * SLOT;
      slot += 1;
    } else {
      for (const child of node.children) place(child, depth + 1);
      const first = node.children[0]!;
      const last = node.children[node.children.length - 1]!;
      node.x = (first.x + last.x) / 2;
    }
    node.y = rootY + depth * LEVEL;
  };
  for (const root of roots) place(root, 0);

  const nodes: LayoutNode[] = [];
  const edges: { from: LayoutNode; to: LayoutNode }[] = [];
  const push = (node: LayoutNode) => {
    nodes.push(node);
    for (const child of node.children) {
      edges.push({ from: node, to: child });
      push(child);
    }
  };
  for (const root of roots) push(root);

  const maxY = Math.max(...nodes.map((node) => node.y));
  const start = {
    x: roots.reduce((sum, root) => sum + root.x, 0) / roots.length,
    y: PAD + 6,
  };

  return {
    roots,
    nodes,
    edges,
    start,
    width: PAD * 2 + slot * SLOT,
    height: maxY + NODE / 2 + PAD,
  };
}

export interface SessionTreeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messages: SessionMessage[];
  activeLeafId: string | null;
  botName: string;
  botAvatarUrl: string | null;
  botAvatarBlurred?: boolean;
  botInitials: string;
  onJump: (messageId: string) => void;
}

/** A visual map of the conversation: greetings at the top, replies below. */
export function SessionTreeDialog(props: SessionTreeDialogProps) {
  const [selectedId, setSelectedId] = createSignal<string | null>(null);
  const layout = createMemo(() => computeLayout(props.messages));
  const selectedNode = createMemo(() =>
    layout().nodes.find((node) => node.message.id === selectedId()),
  );
  const activeIds = createMemo(
    () =>
      new Set(
        activePathOf(props.messages, props.activeLeafId).map(
          (message) => message.id,
        ),
      ),
  );

  createEffect(
    () => props.open,
    (open) => {
      if (open) setSelectedId(null);
    },
  );

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="h-[calc(100dvh-1rem)]! w-[calc(100%-1rem)]! max-w-none! sm:h-[calc(100dvh-2rem)]! sm:w-[calc(100%-2rem)]!">
        <DialogHeader>
          <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
            <GitBranchIcon class="size-5" />
          </span>
          <DialogTitle>Session tree</DialogTitle>
          <DialogDescription>
            Select a node to preview its message, then jump there.
          </DialogDescription>
        </DialogHeader>

        <Show
          when={layout().nodes.length > 0}
          fallback={
            <div class="text-muted-foreground grid place-items-center gap-2 rounded-lg border border-dashed p-10 text-center text-xs">
              <GitBranchIcon class="size-5" />
              <p>No messages to map yet.</p>
            </div>
          }
        >
          <div class="border-border bg-background/40 min-h-0 flex-1 overflow-auto rounded-xl border">
            <div class="flex h-max min-h-full w-max min-w-full items-center justify-center p-4">
              <div
                class="relative shrink-0"
                style={`width:${layout().width}px;height:${layout().height}px`}
              >
              <svg
                class="pointer-events-none absolute inset-0 overflow-visible"
                width={layout().width}
                height={layout().height}
                aria-hidden="true"
              >
                <Show when={layout().start}>
                  {(start) => (
                    <>
                      <circle
                        cx={start().x}
                        cy={start().y}
                        r="3"
                        fill="var(--border)"
                      />
                      <For each={layout().roots}>
                        {(root) => (
                          <path
                            d={edgePath(
                              start().x,
                              start().y,
                              root.x,
                              root.y - NODE / 2,
                            )}
                            fill="none"
                            stroke-width="1.5"
                            stroke={
                              activeIds().has(root.message.id)
                                ? "var(--primary)"
                                : "var(--border)"
                            }
                            stroke-opacity={
                              activeIds().has(root.message.id) ? 0.6 : 1
                            }
                          />
                        )}
                      </For>
                    </>
                  )}
                </Show>
                <For each={layout().edges}>
                  {(edge) => (
                    <path
                      d={edgePath(
                        edge.from.x,
                        edge.from.y + NODE / 2,
                        edge.to.x,
                        edge.to.y - NODE / 2,
                      )}
                      fill="none"
                      stroke-width="1.5"
                      stroke={
                        activeIds().has(edge.to.message.id)
                          ? "var(--primary)"
                          : "var(--border)"
                      }
                      stroke-opacity={
                        activeIds().has(edge.to.message.id) ? 0.6 : 1
                      }
                    />
                  )}
                </For>
              </svg>

              <For each={layout().nodes}>
                {(node) => {
                  const onPath = () => activeIds().has(node.message.id);
                  const selected = () => selectedId() === node.message.id;
                  const isActiveLeaf = () => {
                    const fallback = activePathOf(props.messages, null);
                    const leafId =
                      props.activeLeafId ??
                      fallback[fallback.length - 1]?.id ??
                      null;
                    return node.message.id === leafId;
                  };

                  return (
                    <button
                      type="button"
                      aria-pressed={selected() ? "true" : "false"}
                      class={cn(
                        "bg-background absolute grid cursor-pointer place-items-center overflow-visible rounded-full border-2 transition-all hover:scale-105",
                        selected()
                          ? "border-primary scale-105 opacity-100 ring-2 ring-primary/60"
                          : onPath()
                            ? "border-primary opacity-100"
                            : "border-border opacity-60 hover:opacity-100",
                        !selected() && isActiveLeaf() && "ring-2 ring-primary/40",
                        props.botAvatarBlurred && "overflow-hidden",
                      )}
                      style={`left:${node.x - NODE / 2}px;top:${node.y - NODE / 2}px;width:${NODE}px;height:${NODE}px`}
                      title={`${node.message.role === "user" ? "You" : props.botName}: ${node.message.content.slice(0, 140)}`}
                      onClick={() => setSelectedId(node.message.id)}
                    >
                      <Show
                        when={
                          node.message.role !== "user"
                            ? props.botAvatarUrl
                            : null
                        }
                        fallback={
                          <Show
                            when={node.message.role !== "user"}
                            fallback={
                              <UserIcon class="text-muted-foreground size-5" />
                            }
                          >
                            <span class="text-xs font-medium">
                              {props.botInitials}
                            </span>
                          </Show>
                        }
                      >
                        {(src) => (
                          <img
                            src={src() ?? ""}
                            alt=""
                            class={cn(
                              "size-full rounded-full object-cover",
                              props.botAvatarBlurred && "blur-lg",
                            )}
                          />
                        )}
                      </Show>
                    </button>
                  );
                }}
              </For>
              </div>
            </div>
          </div>
          <Show when={selectedNode()}>
            {(node) => (
              <div class="border-border bg-muted/40 flex shrink-0 items-start justify-between gap-3 rounded-xl border p-3">
                <div class="min-w-0 flex-1 space-y-1">
                  <p class="text-xs font-medium">
                    {node().message.role === "user" ? "You" : props.botName}
                    <span class="text-muted-foreground ml-2 text-[11px] font-normal">
                      Selected message
                    </span>
                  </p>
                  <p
                    class="text-muted-foreground line-clamp-3 text-xs whitespace-pre-wrap"
                    title={node().message.content}
                  >
                    {node().message.content}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  class="shrink-0"
                  onClick={() => props.onJump(node().message.id)}
                >
                  Jump
                  <ChevronRightIcon class="size-4" />
                </Button>
              </div>
            )}
          </Show>
          <p class="text-muted-foreground shrink-0 text-xs">
            Highlighted nodes mark the branch you're reading.
          </p>
        </Show>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => props.onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
