"use client";

import React from "react";
import { Check, Palette } from "lucide-react";
import { THEMES, type ThemeId } from "@/lib/themes";

interface ThemeSwitcherProps {
  value: ThemeId;
  onChange: (theme: ThemeId) => void;
  compact?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
}

export function ThemeSwitcher({
  value,
  onChange,
  compact = false,
  disabled = false,
  readOnly = false,
}: ThemeSwitcherProps) {
  const activeMeta = THEMES.find((t) => t.id === value) ?? THEMES[0];

  if (readOnly) {
    return (
      <div
        title="ثيم الغرفة الحالي (يتحكم به المضيف)"
        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-alt)] px-2.5 py-1 text-[11px] font-bold text-[var(--th-text-secondary)]"
      >
        <span
          className="inline-flex h-3 w-3 items-center justify-center rounded-full border border-black/15"
          style={{
            background: `linear-gradient(135deg, ${activeMeta.swatchPrimary} 50%, ${activeMeta.swatchSecondary} 50%)`,
          }}
        />
        <span>ثيم: {activeMeta.label}</span>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-1.5 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-alt)] ${
        compact ? "p-1" : "p-1.5"
      }`}
      role="radiogroup"
      aria-label="اختيار ثيم التطبيق"
    >
      {!compact && (
        <span className="hidden sm:inline-flex items-center gap-1 px-2 text-[11px] font-extrabold text-[var(--th-text-muted)]">
          <Palette className="h-3.5 w-3.5 text-[var(--th-p1)]" />
          <span>الثيم</span>
        </span>
      )}

      <div className="grid flex-1 grid-cols-3 gap-1">
        {THEMES.map((item) => {
          const isActive = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              disabled={disabled}
              onClick={() => onChange(item.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all active:scale-95 disabled:opacity-60 ${
                compact ? "px-2 py-1 text-[11px]" : "px-2.5 py-2 text-xs"
              } ${
                isActive
                  ? "bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
                  : "text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-muted)] hover:text-[var(--th-text)]"
              }`}
            >
              <span
                className="relative inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-white/40 shadow-xs"
                style={{
                  background: `linear-gradient(135deg, ${item.swatchBg} 0%, ${item.swatchPrimary} 55%, ${item.swatchSecondary} 100%)`,
                }}
              >
                {isActive && <Check className="h-2.5 w-2.5 text-white drop-shadow" />}
              </span>
              <span className="truncate">
                {compact ? item.shortLabel : item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
