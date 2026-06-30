"use client";

import * as React from "react";

type Theme = "light" | "dark";

const ThemeContext = React.createContext<{
  theme: Theme;
  toggle: () => void;
  set: (t: Theme) => void;
} | null>(null);

/**
 * Theme provider. Persists to localStorage and sets the `.dark` class on <html>
 * so SSR + Tailwind dark mode stay in sync without a flash.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // Read the persisted/preferred theme ONCE for initial state. We read from
  // localStorage lazily; SSR renders "light" and the client corrects on mount.
  const [theme, setTheme] = React.useState<Theme>(() => {
    if (typeof window === "undefined") return "light";
    const stored = localStorage.getItem("lc-theme") as Theme | null;
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    return stored ?? (prefersDark ? "dark" : "light");
  });

  // Sync the <html> class + persist whenever the theme changes.
  React.useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    localStorage.setItem("lc-theme", theme);
  }, [theme]);

  const value = React.useMemo(
    () => ({
      theme,
      toggle: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
      set: setTheme,
    }),
    [theme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = React.useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within <ThemeProvider>");
  return ctx;
}
