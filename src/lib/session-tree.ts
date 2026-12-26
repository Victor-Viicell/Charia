import type { SessionMessage } from "./content";

function compareMessages(a: SessionMessage, b: SessionMessage): number {
  return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}

export interface MessageTreeNode {
  message: SessionMessage;
  children: MessageTreeNode[];
}

/** Root-first tree built from the flat message list. */
export function buildMessageTree(messages: SessionMessage[]): MessageTreeNode[] {
  const sorted = [...messages].sort(compareMessages);
  const nodes = new Map<string, MessageTreeNode>();
  for (const message of sorted) {
    nodes.set(message.id, { message, children: [] });
  }

  const roots: MessageTreeNode[] = [];
  for (const message of sorted) {
    const node = nodes.get(message.id);
    if (!node) continue;
    const parent = message.parentId ? nodes.get(message.parentId) : undefined;
    if (parent && parent.message.id !== message.id) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortChildren = (list: MessageTreeNode[]) => {
    list.sort((a, b) => compareMessages(a.message, b.message));
    for (const node of list) sortChildren(node.children);
  };
  sortChildren(roots);
  return roots;
}

/** The linear conversation path from the active leaf back to its root. */
export function activePathOf(
  messages: SessionMessage[],
  activeLeafId: string | null,
): SessionMessage[] {
  if (messages.length === 0) return [];
  const byId = new Map(messages.map((message) => [message.id, message]));
  let current = activeLeafId ? byId.get(activeLeafId) : undefined;
  if (!current) {
    const sorted = [...messages].sort(compareMessages);
    current = sorted[sorted.length - 1];
  }

  const path: SessionMessage[] = [];
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    path.push(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return path.reverse();
}

export interface SiblingInfo {
  index: number;
  count: number;
  prevId: string | null;
  nextId: string | null;
}

/**
 * Branch controls for every message: siblings are messages that share a parent
 * (greetings all share the null root parent). Ordered oldest first.
 */
export function siblingInfoMap(
  messages: SessionMessage[],
): Map<string, SiblingInfo> {
  const groups = new Map<string | null, SessionMessage[]>();
  for (const message of messages) {
    const key = message.parentId ?? null;
    const list = groups.get(key) ?? [];
    list.push(message);
    groups.set(key, list);
  }

  const result = new Map<string, SiblingInfo>();
  for (const list of groups.values()) {
    const sorted = [...list].sort(compareMessages);
    sorted.forEach((message, index) => {
      result.set(message.id, {
        index,
        count: sorted.length,
        prevId: index > 0 ? sorted[index - 1]!.id : null,
        nextId: index < sorted.length - 1 ? sorted[index + 1]!.id : null,
      });
    });
  }
  return result;
}
