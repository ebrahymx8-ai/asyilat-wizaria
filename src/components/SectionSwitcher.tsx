"use client";

import React from "react";
import { Check, Layers } from "lucide-react";
import { getSectionMeta, SECTIONS, type SectionId } from "@/lib/sections";

interface SectionSwitcherProps {
  value: SectionId;
  onChange: (section: SectionId) => void;
  compact?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
}

export function SectionSwitcher({
  value,
  onChange,
  compact = false,
  disabled = false,
  readOnly = false,
}: SectionSwitcherProps) {
  const activeMeta = getSectionMeta(value);

  if (readOnly) {
    return (
      <div
        title="القسم النشط في الغرفة (يتحكم به المضيف)"
        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-alt)] px-2.5 py-1 text-[11px] font-black text-[var(--th-text)]"
      >
        <span aria-hidden="true">{activeMeta.emoji}</span>
        <span>{activeMeta.label}</span>
      </div>
    );
  }

  if (compact) {
    return (
      <div
        className="grid grid-cols-4 gap-1 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface-alt)] p-1"
        role="radiogroup"
        aria-label="اختيار قسم الغرفة"
      >
        {SECTIONS.map((item) => {
          const isActive = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              disabled={disabled}
              onClick={() => onChange(item.id)}
              className={`inline-flex items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[10px] font-black transition-all active:scale-95 disabled:opacity-60 ${
                isActive
                  ? "bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
                  : "text-[var(--th-text-secondary)] hover:bg-[var(--th-surface-muted)] hover:text-[var(--th-text)]"
              }`}
            >
              <span aria-hidden="true">{item.emoji}</span>
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </div>
    );
  }

  // Prominent 4-Card Section Picker for Home Page (/)
  return (
    <div className="space-y-2" role="radiogroup" aria-label="اختر قسم اللعب">
      <div className="flex items-center justify-between px-1">
        <span className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--th-text)]">
          <Layers className="h-3.5 w-3.5 text-[var(--th-p1)]" />
          <span>اختر القسم</span>
        </span>
        <span className="text-[11px] font-bold text-[var(--th-text-muted)]">
          يحدّد اللون والأسئلة تلقائياً
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SECTIONS.map((item) => {
          const isActive = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              disabled={disabled}
              onClick={() => onChange(item.id)}
              className={`relative flex flex-col items-center rounded-2xl border-2 px-2 py-2.5 text-center transition-all active:scale-95 disabled:opacity-60 ${
                isActive
                  ? "border-[var(--th-p1)] bg-[var(--th-p1-soft)] glow-pink"
                  : "border-[var(--th-border-subtle)] bg-[var(--th-surface)] hover:border-[var(--th-p1-border)]"
              }`}
            >
              {isActive && (
                <span className="absolute top-1.5 left-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[var(--th-p1)] text-[var(--th-p1-on)]">
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}

              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/25 text-xl shadow-xs"
                style={{
                  background: `linear-gradient(135deg, ${item.swatchBg} 0%, ${item.swatchPrimary} 72%, ${item.swatchSecondary} 100%)`,
                }}
                aria-hidden="true"
              >
                {item.emoji}
              </span>

              <span className="mt-1.5 text-xs font-black text-[var(--th-text)]">
                {item.shortLabel}
              </span>
              <span className="mt-0.5 text-[10px] font-bold leading-tight text-[var(--th-text-muted)]">
                {item.id === "couples"
                  ? "أحمر عودي"
                  : item.id === "boys"
                  ? "أزرق شبابي"
                  : item.id === "girls"
                  ? "وردي دباديب"
                  : "ألوان مرحة"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
