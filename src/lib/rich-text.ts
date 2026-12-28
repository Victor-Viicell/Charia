import { CssTypes, parse, stringify } from "@adobe/css-tools";
import type {
  CssAtRuleAST,
  CssDeclarationAST,
  CssStylesheetAST,
} from "@adobe/css-tools";
import DOMPurify from "dompurify";
import { Converter } from "showdown";

/**
 * Rich text follows SillyTavern's message pipeline:
 * Markdown -> HTML, `<style>` blocks are scoped to the content container,
 * and DOMPurify sanitizes the HTML with class/id names prefixed so author
 * styles cannot collide with the app's Tailwind classes.
 */

const NAME_PREFIX = "custom-";

const converter = new Converter({
  emoji: true,
  literalMidWordUnderscores: true,
  parseImgDimensions: true,
  tables: true,
  underline: true,
  simpleLineBreaks: true,
  strikethrough: true,
  disableForced4SpacesIndentedSublists: true,
  noHeaderId: true,
});

const QUOTE_PAIRS: Record<string, string> = {
  '"': '"',
  "\u201c": "\u201d",
  "\u00ab": "\u00bb",
  "\u300c": "\u300d",
  "\u300e": "\u300f",
  "\uff02": "\uff02",
};

const QUOTE_CHARACTERS = new Set(Object.keys(QUOTE_PAIRS));


const FORBID_TAGS = [
  "script",
  "style",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "select",
  "option",
  "textarea",
  "link",
  "base",
  "meta",
  "title",
  "head",
  "html",
  "body",
  "dialog",
  "template",
  "noscript",
];

const FORBIDDEN_CSS_PROPERTIES = new Set([
  "behavior",
  "-moz-binding",
  "-ms-behavior",
]);

type CssNode = CssAtRuleAST | CssDeclarationAST;

let hooksRegistered = false;

function prefixName(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed.startsWith(NAME_PREFIX)) return trimmed;
  return NAME_PREFIX + trimmed;
}

function registerHooks(): void {
  if (hooksRegistered) return;
  hooksRegistered = true;

  DOMPurify.addHook("uponSanitizeAttribute", (_node, data) => {
    if (data.attrName === "class" && data.attrValue) {
      data.attrValue = data.attrValue
        .split(/\s+/)
        .filter(Boolean)
        .map(prefixName)
        .join(" ");
    } else if (data.attrName === "id" && data.attrValue) {
      data.attrValue = prefixName(data.attrValue);
    } else if (data.attrName === "style" && data.attrValue) {
      const value = data.attrValue.toLowerCase();
      if (
        value.includes("expression(") ||
        value.includes("javascript:") ||
        value.includes("vbscript:") ||
        value.includes("-moz-binding") ||
        /(^|;)\s*behavior\s*:/.test(value)
      ) {
        data.keepAttr = false;
      }
    }
  });

  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.tagName === "A") {
      element.setAttribute("target", "_blank");
      element.setAttribute("rel", "noopener noreferrer");
    } else if (element.tagName === "IMG") {
      element.setAttribute("loading", "lazy");
      element.setAttribute("decoding", "async");
    }
  });
}

function appendQuotedText(parent: Node, text: string): void {
  let plain = "";
  const flush = () => {
    if (plain) {
      parent.appendChild(document.createTextNode(plain));
      plain = "";
    }
  };
  let index = 0;
  while (index < text.length) {
    const character = text[index] ?? "";
    const closeQuote = QUOTE_PAIRS[character];
    if (closeQuote) {
      const end = text.indexOf(closeQuote, index + 1);
      if (end > index) {
        flush();
        const quote = document.createElement("q");
        quote.appendChild(document.createTextNode(character));
        appendQuotedText(quote, text.slice(index + 1, end));
        quote.appendChild(document.createTextNode(closeQuote));
        parent.appendChild(quote);
        index = end + 1;
        continue;
      }
    }
    plain += character;
    index += 1;
  }
  flush();
}

function wrapQuotesInDom(root: DocumentFragment): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!Array.from(text.data).some((char) => QUOTE_CHARACTERS.has(char))) {
      continue;
    }
    const parent = text.parentElement;
    if (parent) {
      const ancestor = parent.closest(
        "code, pre, kbd, samp, var, textarea, script, style",
      );
      if (ancestor) continue;
    }
    textNodes.push(text);
  }

  for (const text of textNodes) {
    if (!text.parentNode) continue;
    const fragment = document.createDocumentFragment();
    appendQuotedText(fragment, text.data);
    text.replaceWith(fragment);
  }
}

function appendStreamCursor(root: DocumentFragment): void {
  const cursor = document.createElement("span");
  cursor.className = "rich-stream-cursor";
  cursor.setAttribute("aria-hidden", "true");
  cursor.textContent = "▍";

  let target: Element | DocumentFragment = root;
  for (;;) {
    const children = Array.from(target.children);
    let last: Element | undefined;
    for (let index = children.length - 1; index >= 0; index -= 1) {
      const candidate = children[index];
      if (
        candidate &&
        candidate.tagName !== "STYLE" &&
        candidate.tagName !== "SCRIPT" &&
        candidate.tagName !== "BR"
      ) {
        last = candidate;
        break;
      }
    }
    if (!last) break;
    target = last;
  }
  target.appendChild(cursor);
}

function sanitizeHtml(html: string, cursor: boolean): string {
  registerHooks();
  const clean = DOMPurify.sanitize(html, {
    RETURN_DOM: false,
    RETURN_DOM_FRAGMENT: false,
    RETURN_TRUSTED_TYPE: false,
    ADD_ATTR: ["target"],
    FORBID_TAGS,
  });
  const template = document.createElement("template");
  template.innerHTML = typeof clean === "string" ? clean : String(clean);
  wrapQuotesInDom(template.content);
  if (cursor) appendStreamCursor(template.content);
  return template.innerHTML;
}

function extractStyleBlocks(html: string): {
  html: string;
  styles: string[];
} {
  const styles: string[] = [];
  const stripped = html.replace(
    /<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi,
    (_match, css: string) => {
      styles.push(css);
      return "";
    },
  );
  return { html: stripped, styles };
}

/** Rewrites `.class` and `#id` references in a selector to match prefixed HTML. */
function transformSelectorNames(selector: string): string {
  let output = "";
  let bracketDepth = 0;
  let quote: string | null = null;

  for (let index = 0; index < selector.length; index += 1) {
    const character = selector[index] ?? "";

    if (quote) {
      output += character;
      if (character === "\\") {
        output += selector[index + 1] ?? "";
        index += 1;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      output += character;
      continue;
    }
    if (character === "[") {
      bracketDepth += 1;
      output += character;
      continue;
    }
    if (character === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      output += character;
      continue;
    }

    if (
      bracketDepth === 0 &&
      (character === "." || character === "#") &&
      /[A-Za-z_-]/.test(selector[index + 1] ?? "")
    ) {
      let end = index + 2;
      while (end < selector.length && /[\w-]/.test(selector[end] ?? "")) {
        end += 1;
      }
      const name = selector.slice(index + 1, end);
      output += character + (name.startsWith(NAME_PREFIX) ? name : NAME_PREFIX + name);
      index = end - 1;
      continue;
    }

    output += character;
  }

  return output;
}

function scopeSelector(selector: string, scope: string): string {
  const transformed = transformSelectorNames(selector.trim());
  if (!transformed) return "";
  if (transformed === ":root" || transformed === "html" || transformed === "body") {
    return scope;
  }
  return `${scope} ${transformed}`;
}

function isSafeDeclaration(declaration: CssDeclarationAST): boolean {
  const property = declaration.property.trim().toLowerCase();
  if (FORBIDDEN_CSS_PROPERTIES.has(property)) return false;
  const value = declaration.value.toLowerCase();
  return (
    !value.includes("expression(") &&
    !value.includes("javascript:") &&
    !value.includes("vbscript:")
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function rewriteAnimationValue(
  property: string,
  value: string,
  keyframes: Map<string, string>,
): string {
  if (keyframes.size === 0) return value;
  if (property === "animation-name") {
    return value
      .split(",")
      .map((part) => keyframes.get(part.trim()) ?? part)
      .join(", ");
  }
  if (property !== "animation") return value;
  let next = value;
  for (const [from, to] of keyframes) {
    next = next.replace(
      new RegExp(`(^|[^\\w-])${escapeRegExp(from)}(?![\\w-])`, "g"),
      `$1${to}`,
    );
  }
  return next;
}

function filterDeclarations<T extends { type: CssTypes }>(
  declarations: T[],
  keyframes: Map<string, string>,
): T[] {
  return declarations.filter((declaration) => {
    if (declaration.type !== CssTypes.declaration) return true;
    const item = declaration as unknown as CssDeclarationAST;
    if (!isSafeDeclaration(item)) return false;
    item.value = rewriteAnimationValue(
      item.property.trim().toLowerCase(),
      item.value,
      keyframes,
    );
    return true;
  });
}

function collectKeyframeRenames(
  rules: CssNode[],
  renames: Map<string, string>,
): void {
  for (const rule of rules) {
    if (rule.type === CssTypes.keyframes) {
      const next = rule.name.startsWith(NAME_PREFIX)
        ? rule.name
        : NAME_PREFIX + rule.name;
      renames.set(rule.name, next);
      rule.name = next;
    } else if ("rules" in rule && Array.isArray(rule.rules)) {
      collectKeyframeRenames(rule.rules, renames);
    }
  }
}

function sanitizeRuleList(
  rules: CssNode[],
  scope: string,
  keyframes: Map<string, string>,
): CssNode[] {
  const output: CssNode[] = [];

  for (const rule of rules) {
    if (
      rule.type === CssTypes.import ||
      rule.type === CssTypes.namespace ||
      rule.type === CssTypes.charset
    ) {
      continue;
    }

    if (rule.type === CssTypes.rule) {
      const selectors = rule.selectors
        .map((selector) => scopeSelector(selector, scope))
        .filter(Boolean);
      if (selectors.length === 0) continue;
      rule.selectors = selectors;
      rule.declarations = filterDeclarations(rule.declarations, keyframes);
      output.push(rule);
      continue;
    }

    if (rule.type === CssTypes.keyframes) {
      for (const frame of rule.keyframes) {
        if (frame.type === CssTypes.keyframe) {
          frame.declarations = filterDeclarations(
            frame.declarations,
            keyframes,
          );
        }
      }
      output.push(rule);
      continue;
    }

    if (rule.type === CssTypes.fontFace) {
      rule.declarations = filterDeclarations(rule.declarations, keyframes);
      output.push(rule);
      continue;
    }

    if ("rules" in rule && Array.isArray(rule.rules)) {
      rule.rules = sanitizeRuleList(rule.rules, scope, keyframes);
      output.push(rule);
    }
  }

  return output;
}

function scopeCss(cssText: string, scope: string): string {
  const cleaned = cssText.replace(/<br\s*\/?>/gi, "");
  try {
    const ast = parse(cleaned, { silent: true }) as CssStylesheetAST;
    const rules = ast.stylesheet.rules as CssNode[];
    const keyframes = new Map<string, string>();
    collectKeyframeRenames(rules, keyframes);
    ast.stylesheet.rules = sanitizeRuleList(
      rules,
      scope,
      keyframes,
    ) as CssStylesheetAST["stylesheet"]["rules"];
    // A style element is inserted via innerHTML, so `</style>` must not escape.
    return stringify(ast).replace(/<\//g, "<\\/");
  } catch {
    return "";
  }
}

export interface RenderRichTextOptions {
  /** Appends the blinking stream cursor to the end of the content. */
  cursor?: boolean;
}

/** Approximate visible text length without style blocks or HTML tags. */
export function richTextTextLength(rawText: string): number {
  return rawText
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim().length;
}

/** Renders user-authored Markdown, HTML, and scoped `<style>` CSS to safe HTML. */
export function renderRichText(
  rawText: string,
  scopeId: string,
  options: RenderRichTextOptions = {},
): string {
  const source = rawText ?? "";
  if (!source.trim()) {
    return options.cursor
      ? '<span class="rich-stream-cursor" aria-hidden="true">▍</span>'
      : "";
  }

  const html = converter.makeHtml(source);
  const extracted = extractStyleBlocks(html);
  const sanitized = sanitizeHtml(extracted.html, Boolean(options.cursor));
  const scope = `[data-rich-scope="${scopeId}"]`;
  const css = extracted.styles
    .map((style) => scopeCss(style, scope))
    .filter(Boolean)
    .join("\n");

  return css ? `${sanitized}<style>${css}</style>` : sanitized;
}
