"use client";

import React, { useId } from "react";
import { useSection } from "@/components/SectionProvider";
import { getSectionMeta, type SectionId } from "@/lib/sections";

interface CyberLogoProps {
  compact?: boolean;
  variant?: "hero" | "compact";
  sectionOverride?: SectionId;
  className?: string;
}

export function CyberLogo({
  compact = false,
  variant,
  sectionOverride,
  className = "",
}: CyberLogoProps) {
  const { section: ctxSection } = useSection();
  const activeSection = sectionOverride ?? ctxSection;
  const meta = getSectionMeta(activeSection);

  const uid = useId().replace(/:/g, "");
  const isCompact = variant ? variant === "compact" : compact;
  const frameGradId = `aw-frame-${uid}`;
  const qGradId = `aw-q-${uid}`;

  if (isCompact) {
    return (
      <div className={`inline-flex items-center gap-2 select-none ${className}`}>
        <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
          <div
            className="absolute inset-0 rounded-xl opacity-35 blur-sm"
            style={{
              background:
                "linear-gradient(135deg, var(--th-logo-p1), var(--th-logo-p2))",
            }}
            aria-hidden="true"
          />
          <LogoMarkSvg
            section={activeSection}
            frameGradId={frameGradId}
            qGradId={qGradId}
          />
        </div>
        <div className="flex flex-col text-right leading-none">
          <span className="text-sm font-black tracking-tight text-[var(--th-text)]">
            أسئلة{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  "linear-gradient(to left, var(--th-logo-p1), var(--th-logo-p2))",
              }}
            >
              وزارية
            </span>
          </span>
          <span className="mt-0.5 text-[9px] font-bold text-[var(--th-text-muted)]">
            {meta.label} {meta.emoji}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center text-center select-none ${className}`}
    >
      {/* Prominent Hero Emblem */}
      <div className="relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center">
        <div
          className="absolute -inset-2 rounded-3xl opacity-35 blur-xl"
          style={{
            background:
              "radial-gradient(circle, var(--th-logo-p1) 0%, var(--th-logo-p2) 65%, transparent 100%)",
          }}
          aria-hidden="true"
        />
        <LogoMarkSvg
          section={activeSection}
          frameGradId={frameGradId}
          qGradId={qGradId}
        />
      </div>

      {/* Bold Arabic Wordmark */}
      <h1 className="mt-3.5 text-3xl sm:text-4xl font-black tracking-tight text-[var(--th-text)] leading-none">
        أسئلة{" "}
        <span
          className="bg-clip-text text-transparent"
          style={{
            backgroundImage:
              "linear-gradient(to left, var(--th-logo-p1), var(--th-logo-p2))",
          }}
        >
          وزارية
        </span>
      </h1>

      {/* Section Tagline Pill */}
      <div className="mt-2.5 inline-flex items-center gap-2 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3.5 py-1 shadow-xs">
        <span aria-hidden="true" className="text-xs">
          {meta.emoji}
        </span>
        <span className="text-[11px] font-extrabold tracking-wide text-[var(--th-text-secondary)]">
          {meta.tagline}
        </span>
      </div>
    </div>
  );
}

function LogoMarkSvg({
  section,
  frameGradId,
  qGradId,
}: {
  section: SectionId;
  frameGradId: string;
  qGradId: string;
}) {
  return (
    <svg
      viewBox="0 0 128 128"
      className="relative h-full w-full drop-shadow-[0_8px_18px_rgba(0,0,0,0.18)]"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="شعار تطبيق أسئلة وزارية"
    >
      <defs>
        <linearGradient id={frameGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style={{ stopColor: "var(--th-logo-p1)" }} />
          <stop offset="100%" style={{ stopColor: "var(--th-logo-p2)" }} />
        </linearGradient>
        <linearGradient id={qGradId} x1="100%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" style={{ stopColor: "var(--th-logo-q-1)" }} />
          <stop offset="100%" style={{ stopColor: "var(--th-logo-q-2)" }} />
        </linearGradient>
      </defs>

      {/* Back Partner Card (Duo / Connection Layer — P2) */}
      <g transform="rotate(11 72 62)">
        <rect
          x="36"
          y="15"
          width="68"
          height="90"
          rx="18"
          style={{
            fill: "var(--th-logo-back-fill)",
            stroke: "var(--th-logo-p2)",
          }}
          strokeWidth="4"
        />
        <line
          x1="78"
          y1="30"
          x2="92"
          y2="30"
          style={{ stroke: "var(--th-logo-p2)" }}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeOpacity="0.7"
        />
        <circle
          cx="88"
          cy="90"
          r="4"
          style={{ fill: "var(--th-logo-p2)" }}
          fillOpacity="0.85"
        />
      </g>

      {/* Front Official Question & Challenge Card (P1 + Gradient Frame) */}
      <g transform="rotate(-6 56 64)">
        <rect
          x="20"
          y="16"
          width="72"
          height="96"
          rx="19"
          style={{ fill: "var(--th-logo-fill)" }}
          stroke={`url(#${frameGradId})`}
          strokeWidth="4.5"
        />

        {/* Top Official Card Strip */}
        <line
          x1="38"
          y1="27"
          x2="74"
          y2="27"
          style={{ stroke: "var(--th-logo-p1)" }}
          strokeOpacity="0.3"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Clean Geometric Arabic Question Mark (؟) */}
        <path
          d="M 69 49 A 13 13 0 0 0 43 49 C 43 58 56 59 56 67 L 56 69"
          stroke={`url(#${qGradId})`}
          strokeWidth="7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />

        {/* Section-Adaptive Accent Dot under Question Mark */}
        {section === "boys" ? (
          /* Sharp Youth Lightning Spark for Boys */
          <polygon
            points="58,77 48,89 55,89 53,99 64,86 57,86"
            style={{ fill: "var(--th-logo-accent)" }}
          />
        ) : section === "girls" ? (
          /* Cute Mini Pink Teddy Bear Head for Girls */
          <g>
            <circle cx="49" cy="82" r="4" style={{ fill: "var(--th-logo-p2)" }} />
            <circle cx="63" cy="82" r="4" style={{ fill: "var(--th-logo-p2)" }} />
            <circle cx="56" cy="89" r="8.2" style={{ fill: "var(--th-logo-accent)" }} />
            <ellipse cx="56" cy="91.5" rx="3.8" ry="2.8" fill="#FCE7F3" />
            <circle cx="53.3" cy="87.5" r="1.1" fill="#FFFFFF" />
            <circle cx="58.7" cy="87.5" r="1.1" fill="#FFFFFF" />
            <circle cx="56" cy="90.6" r="1.2" style={{ fill: "var(--th-logo-p1)" }} />
          </g>
        ) : section === "kids" ? (
          /* Joyful Sunny Star Dot for Kids */
          <polygon
            points="56,77 59.2,83.8 66.6,84.8 61.2,89.8 62.6,97.2 56,93.6 49.4,97.2 50.8,89.8 45.4,84.8 52.8,83.8"
            style={{ fill: "var(--th-logo-accent)" }}
          />
        ) : (
          /* Oud Crimson Romantic Heart Dot for Couples */
          <path
            d="M 56 97 L 48 89.5 C 44.8 86.4 44.8 81.6 48.3 79.4 C 51 77.7 54.3 78.8 56 81.6 C 57.7 78.8 61 77.7 63.7 79.4 C 67.2 81.6 67.2 86.4 64 89.5 Z"
            style={{ fill: "var(--th-logo-accent)" }}
          />
        )}

        {/* Corner Duo Connection Dots */}
        <circle cx="32" cy="102" r="3.2" style={{ fill: "var(--th-logo-p1)" }} />
        <circle cx="42" cy="102" r="3.2" style={{ fill: "var(--th-logo-p2)" }} />
      </g>

      {/* Live Connection Spark Arc linking the two cards */}
      <path
        d="M 103 27 C 112 34 114 44 110 53"
        style={{ stroke: "var(--th-logo-p2)" }}
        strokeWidth="3"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      <circle cx="109" cy="21" r="3.5" style={{ fill: "var(--th-logo-accent)" }} />
    </svg>
  );
}
