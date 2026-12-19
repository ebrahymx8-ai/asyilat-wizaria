"use client";

import React from "react";
import { Flame } from "lucide-react";

interface SpicyBadgeProps {
  compact?: boolean;
  className?: string;
}

export function SpicyBadge({ compact = false, className = "" }: SpicyBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border border-[var(--th-p1)] bg-[var(--th-p1)] font-black text-[var(--th-p1-on)] glow-pink ${
        compact ? "px-2 py-0.5 text-[10px]" : "px-3 py-1 text-xs"
      } ${className}`}
    >
      <Flame className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} />
      <span>محرج جداً</span>
    </span>
  );
}
