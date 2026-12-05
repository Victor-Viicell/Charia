import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  untrack,
  useContext,
  type Accessor,
  type ParentComponent,
} from "solid-js";

/** The four official Catppuccin flavors. */
export type ThemeName = "latte" | "frappe" | "macchiato" | "mocha";

export interface ThemeDefinition {
  /** Value written to `data-theme` on the document root. */
  name: ThemeName;
  /** Human readable flavor name. */
  label: string;
  /** Whether the flavor is a dark palette. */
  isDark: boolean;
  /** Flavor Base color, used as the preview chip background. */
  base: string;
  /** Representative accent (Mauve) used for previews/swatches. */
  accent: string;
}

export const THEMES: readonly ThemeDefinition[] = [
  { name: "latte", label: "Latte", isDark: false, base: "#eff1f5", accent: "#8839ef" },
  { name: "frappe", label: "Frappé", isDark: true, base: "#303446", accent: "#ca9ee6" },
  { name: "macchiato", label: "Macchiato", isDark: true, base: "#24273a", accent: "#c6a0f6" },
  { name: "mocha", label: "Mocha", isDark: true, base: "#1e1e2e", accent: "#cba6f7" },
];

export const DEFAULT_THEME: ThemeName = "mocha";
export const THEME_STORAGE_KEY = "charia-theme";

const themeByName = new Map(THEMES.map((theme) => [theme.name, theme]));

export function isThemeName(value: unknown): value is ThemeName {
  return typeof value === "string" && themeByName.has(value as ThemeName);
}

export function getTheme(name: ThemeName): ThemeDefinition {
  return themeByName.get(name) ?? themeByName.get(DEFAULT_THEME)!;
}

function storage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Reads the persisted flavor, falling back to {@link DEFAULT_THEME}. */
export function readStoredTheme(storageKey = THEME_STORAGE_KEY): ThemeName {
  try {
    const stored = storage()?.getItem(storageKey);
    return isThemeName(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

/** Applies a flavor's `data-theme` and `dark` class to the document root. */
export function applyTheme(name: ThemeName): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const flavor = getTheme(name);
  root.dataset.theme = flavor.name;
  root.classList.toggle("dark", flavor.isDark);
  root.style.colorScheme = flavor.isDark ? "dark" : "light";
}

/**
 * Applies the persisted flavor before the first render to avoid a flash of the
 * default theme. Safe to call when `document`/`localStorage` are unavailable.
 */
export function applyStoredTheme(storageKey = THEME_STORAGE_KEY): ThemeName {
  const name = readStoredTheme(storageKey);
  applyTheme(name);
  return name;
}

export interface ThemeContextValue {
  /** Current flavor name. */
  theme: Accessor<ThemeName>;
  /** Switch to another flavor and persist the choice. */
  setTheme: (name: ThemeName) => void;
  /** All available flavors. */
  themes: readonly ThemeDefinition[];
  /** Current flavor definition. */
  current: Accessor<ThemeDefinition>;
  /** Whether the current flavor is dark. */
  isDark: Accessor<boolean>;
}

const ThemeContext = createContext<ThemeContextValue>();

export interface ThemeProviderProps {
  /** Persisted flavor to use when nothing is stored. Defaults to Mocha. */
  defaultTheme?: ThemeName;
  /** Local storage key used to persist the selected flavor. */
  storageKey?: string;
}

/**
 * Theme wrapper context. Mount it once near the app root, then read the
 * current flavor anywhere below it with {@link useTheme}.
 */
export const ThemeProvider: ParentComponent<ThemeProviderProps> = (props) => {
  const storageKey = untrack(() => props.storageKey) ?? THEME_STORAGE_KEY;
  const initialTheme =
    untrack(() => props.defaultTheme) ?? readStoredTheme(storageKey);

  const [theme, setTheme] = createSignal<ThemeName>(initialTheme);

  createEffect(theme, (name) => {
    applyTheme(name);
    try {
      storage()?.setItem(storageKey, name);
    } catch {
      // Persistence is best-effort (e.g. private browsing / disabled storage).
    }
  });

  const value: ThemeContextValue = {
    theme,
    setTheme: (name) => setTheme(name),
    themes: THEMES,
    current: createMemo(() => getTheme(theme())),
    isDark: createMemo(() => getTheme(theme()).isDark),
  };

  return <ThemeContext value={value}>{props.children}</ThemeContext>;
};

/** Returns the nearest {@link ThemeProvider} context. */
export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
