export type SectionId = "couples" | "boys" | "girls" | "kids";

export interface SectionMeta {
  id: SectionId;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  emoji: string;
  swatchPrimary: string;
  swatchSecondary: string;
  swatchBg: string;
  isDark: boolean;
  allowSpicy: boolean;
}

export const DEFAULT_SECTION: SectionId = "couples";
export const SECTION_STORAGE_KEY = "asyilat_wizaria_section";

export const SECTIONS: SectionMeta[] = [
  {
    id: "couples",
    label: "قسم الكبلز",
    shortLabel: "كبلز",
    tagline: "أحمر عودي • أجواء ثنائية رومانسية وجريئة",
    description: "أسئلة وتحديات ثنائية للمرتبطين بأجواء دافئة وممتعة",
    emoji: "❤️",
    swatchPrimary: "#BE123C",
    swatchSecondary: "#FCD34D",
    swatchBg: "#18070C",
    isDark: true,
    allowSpicy: true,
  },
  {
    id: "boys",
    label: "قسم الأولاد",
    shortLabel: "أولاد",
    tagline: "أزرق شبابي • كورة، بر، سيارات وفزعات",
    description: "أسئلة وتحديات شبابية سعودية وخليجية سريعة بين العيال",
    emoji: "⚡",
    swatchPrimary: "#1D4ED8",
    swatchSecondary: "#0284C7",
    swatchBg: "#F2F7FF",
    isDark: false,
    allowSpicy: true,
  },
  {
    id: "girls",
    label: "قسم البنات",
    shortLabel: "بنات",
    tagline: "وردي ناعم • دباديب، ذوق، صداقات وسوالف",
    description: "أسئلة وتحديات بناتية لطيفة وممتعة بين الصديقات",
    emoji: "🧸",
    swatchPrimary: "#DB2777",
    swatchSecondary: "#F472B6",
    swatchBg: "#FFF5FA",
    isDark: false,
    allowSpicy: true,
  },
  {
    id: "kids",
    label: "قسم الأطفال",
    shortLabel: "أطفال",
    tagline: "ألوان مرحة • أسئلة وتحديات آمنة ومسلّية",
    description: "مغامرات وأسئلة وتحديات مرحة وآمنة تماماً للأطفال",
    emoji: "🎈",
    swatchPrimary: "#0EA5E9",
    swatchSecondary: "#F59E0B",
    swatchBg: "#F8FCFF",
    isDark: false,
    allowSpicy: false,
  },
];

export function isValidSection(value: unknown): value is SectionId {
  return (
    value === "couples" ||
    value === "boys" ||
    value === "girls" ||
    value === "kids"
  );
}

/**
 * Backward-compatible resolver: legacy rooms that only have `theme` (and no `section`)
 * automatically resolve to `couples`.
 */
export function resolveRoomSection(
  room?: { section?: unknown } | null
): SectionId {
  return isValidSection(room?.section) ? room.section : DEFAULT_SECTION;
}

export function getSectionMeta(section: SectionId): SectionMeta {
  return SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
}

export function isSpicyAllowedForSection(section: SectionId): boolean {
  return getSectionMeta(section).allowSpicy;
}

export function loadStoredSection(): SectionId {
  if (typeof window === "undefined") return DEFAULT_SECTION;
  try {
    const stored = window.localStorage.getItem(SECTION_STORAGE_KEY);
    return isValidSection(stored) ? stored : DEFAULT_SECTION;
  } catch {
    return DEFAULT_SECTION;
  }
}

export function saveStoredSection(section: SectionId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SECTION_STORAGE_KEY, section);
  } catch {
    // Ignore storage errors
  }
}

export function applySectionToDocument(section: SectionId): void {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-section", section);
  const meta = getSectionMeta(section);
  document.documentElement.classList.toggle("dark", meta.isDark);

  const themeColorMeta = document.querySelector('meta[name="theme-color"]');
  if (themeColorMeta) {
    themeColorMeta.setAttribute("content", meta.swatchBg);
  }
}
