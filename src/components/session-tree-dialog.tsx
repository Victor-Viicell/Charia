import { For, Show, createMemo, createSignal } from "solid-js";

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
  botInitials: string;
  onJump: (messageId: string) => void;
}

/** A visual map of the conversation: greetings at the top, replies below. */
export function SessionTreeDialog(props: SessionTreeDialogProps) {
  const [hoveredId, setHoveredId] = createSignal<string | null>(null);
  const layout = createMemo(() => computeLayout(props.messages));
  const activeIds = createMemo(
    () =>
      new Set(
        activePathOf(props.messages, props.activeLeafId).map(
          (message) => message.id,
        ),
      ),
  );

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent class="sm:max-w-4xl">
        <DialogHeader>
          <span class="bg-primary/10 text-primary mb-1 grid size-10 place-items-center rounded-full">
            <GitBranchIcon class="size-5" />
          </span>
          <DialogTitle>Session tree</DialogTitle>
          <DialogDescription>
            The conversation as a tree. Greetings start at the top and every
            branch grows downward. Click a node to jump to that point in the
            chat.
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
          <div class="border-border bg-background/40 max-h-[65vh] overflow-auto rounded-xl border">
            <div
              class="relative"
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
                  const isActiveLeaf = () => {
                    const fallback = activePathOf(props.messages, null);
                    const leafId =
                      props.activeLeafId ??
                      fallback[fallback.length - 1]?.id ??
                      null;
                    return node.message.id === leafId;
                  };
                  const hovered = () => hoveredId() === node.message.id;

                  return (
                    <button
                      type="button"
                      class={cn(
                        "bg-background absolute grid cursor-pointer place-items-center overflow-visible rounded-full border-2 transition-all hover:scale-105",
                        onPath()
                          ? "border-primary opacity-100"
                          : "border-border opacity-60 hover:opacity-100",
                        isActiveLeaf() && "ring-2 ring-primary/40",
                      )}
                      style={`left:${node.x - NODE / 2}px;top:${node.y - NODE / 2}px;width:${NODE}px;height:${NODE}px`}
                      title={`${node.message.role === "user" ? "You" : props.botName}: ${node.message.content.slice(0, 140)}`}
                      onMouseEnter={() => setHoveredId(node.message.id)}
                      onMouseLeave={() =>
                        setHoveredId((current) =>
                          current === node.message.id ? null : current,
                        )
                      }
                      onClick={() => props.onJump(node.message.id)}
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
                            class="size-full rounded-full object-cover"
                          />
                        )}
                      </Show>
                      <Show when={hovered()}>
                        <span class="pointer-events-none absolute top-1/2 left-full ml-1.5 flex -translate-y-1/2 items-center gap-0.5 text-xs font-medium whitespace-nowrap text-emerald-500">
                          Jump
                          <ChevronRightIcon class="size-3.5" />
                        </span>
                      </Show>
                    </button>
                  );
                }}
              </For>
            </div>
          </div>
          <p class="text-muted-foreground text-xs">
            Highlighted nodes are the branch you are reading. Click a node to
            jump there and continue from it.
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
