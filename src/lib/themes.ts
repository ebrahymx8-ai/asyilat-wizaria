export type ThemeId = "cyberpunk" | "pink_white" | "royal_blue_white";

export interface ThemeMeta {
  id: ThemeId;
  label: string;
  shortLabel: string;
  swatchPrimary: string;
  swatchSecondary: string;
  swatchBg: string;
  isDark: boolean;
}

export const DEFAULT_THEME: ThemeId = "cyberpunk";
export const THEME_STORAGE_KEY = "asyilat_wizaria_theme";

export const THEMES: ThemeMeta[] = [
  {
    id: "cyberpunk",
    label: "سايبر بنك",
    shortLabel: "سايبر",
    swatchPrimary: "#FF007F",
    swatchSecondary: "#00F0FF",
    swatchBg: "#06060E",
    isDark: true,
  },
  {
    id: "pink_white",
    label: "بنك وأبيض",
    shortLabel: "بنك",
    swatchPrimary: "#DB2777",
    swatchSecondary: "#F472B6",
    swatchBg: "#FFF8FB",
    isDark: false,
  },
  {
    id: "royal_blue_white",
    label: "أزرق ملكي",
    shortLabel: "ملكي",
    swatchPrimary: "#1D4ED8",
    swatchSecondary: "#0284C7",
    swatchBg: "#F6F9FF",
    isDark: false,
  },
];

export function isValidTheme(value: unknown): value is ThemeId {
  return (
    value === "cyberpunk" ||
    value === "pink_white" ||
    value === "royal_blue_white"
  );
}

export function loadStoredTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isValidTheme(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function saveStoredTheme(theme: ThemeId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}

export function applyThemeToDocument(theme: ThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", theme);
  const meta = THEMES.find((t) => t.id === theme);
  document.documentElement.classList.toggle("dark", meta?.isDark ?? true);

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta && meta) {
    themeColorMeta.setAttribute("content", meta.swatchBg);
  }
}
