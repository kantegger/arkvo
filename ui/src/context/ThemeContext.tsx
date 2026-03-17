import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

/**
 * Three visual directions:
 *   executive — Warm Executive (warm tones, serif headings, soft shadows)
 *   command   — Bold Command   (dark, monospace data, hard borders, dense)
 *   calm      — Modern Calm    (light, soft blue, pill badges, airy)
 */
export type Theme = "executive" | "command" | "calm";

const THEME_ORDER: Theme[] = ["executive", "command", "calm"];

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
}

export const THEME_STORAGE_KEY = "arkvo.theme";

const THEME_META_COLORS: Record<Theme, string> = {
  executive: "#f5f0e8",
  command: "#1a1a2e",
  calm: "#f8f9fc",
};

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function isValidTheme(value: string | null): value is Theme {
  return value === "executive" || value === "command" || value === "calm";
}

function resolveInitialTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isValidTheme(stored)) return stored;
  } catch {
    // ignore
  }
  return "command"; // default
}

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  // Remove all theme classes, add the active one
  for (const t of THEME_ORDER) {
    root.classList.toggle(`theme-${t}`, t === theme);
  }

  // Dark color-scheme for command, light for others
  const isDark = theme === "command";
  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";

  // Update meta theme-color
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta instanceof HTMLMetaElement) {
    meta.setAttribute("content", THEME_META_COLORS[theme]);
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(resolveInitialTheme);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
  }, []);

  const cycleTheme = useCallback(() => {
    setThemeState((current) => {
      const idx = THEME_ORDER.indexOf(current);
      return THEME_ORDER[(idx + 1) % THEME_ORDER.length]!;
    });
  }, []);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const value = useMemo(() => ({ theme, setTheme, cycleTheme }), [theme, setTheme, cycleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return context;
}
