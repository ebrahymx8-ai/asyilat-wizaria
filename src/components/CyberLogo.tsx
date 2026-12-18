"use client";

import React from "react";

interface CyberLogoProps {
  compact?: boolean;
  className?: string;
}

export function CyberLogo({ compact = false, className = "" }: CyberLogoProps) {
  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <div
        className={`relative shrink-0 ${
          compact ? "h-11 w-11" : "h-20 w-20"
        } flex items-center justify-center`}
      >
        {/* Outer Theme Halo */}
        <div
          className="absolute inset-0 rounded-2xl blur-md opacity-45"
          style={{
            background:
              "linear-gradient(135deg, var(--th-p1), var(--th-p2))",
          }}
          aria-hidden="true"
        />
        <svg
          viewBox="0 0 128 128"
          className="relative h-full w-full drop-shadow-[0_6px_14px_rgba(0,0,0,0.22)]"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-label="شعار أسئلة وزارية"
        >
          <defs>
            <linearGradient id="logoFrame" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" style={{ stopColor: "var(--th-logo-stroke-1)" }} />
              <stop offset="55%" style={{ stopColor: "var(--th-logo-stroke-2)" }} />
              <stop offset="100%" style={{ stopColor: "var(--th-logo-stroke-3)" }} />
            </linearGradient>
            <linearGradient id="logoBolt" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" style={{ stopColor: "var(--th-logo-bolt-1)" }} />
              <stop offset="100%" style={{ stopColor: "var(--th-logo-bolt-2)" }} />
            </linearGradient>
          </defs>

          {/* Chamfered Official Dossier Shape */}
          <polygon
            points="22,8 92,8 118,34 118,112 104,120 12,120 12,20"
            style={{ fill: "var(--th-logo-fill)" }}
            fillOpacity="0.97"
            stroke="url(#logoFrame)"
            strokeWidth="3.5"
          />

          {/* Top Dossier Tab */}
          <polygon
            points="22,8 66,8 58,20 14,20"
            style={{ fill: "var(--th-p1)" }}
            fillOpacity="0.22"
          />
          <line
            x1="22"
            y1="26"
            x2="90"
            y2="26"
            style={{ stroke: "var(--th-p2)" }}
            strokeOpacity="0.45"
            strokeWidth="1.5"
          />

          {/* Geometric Heart */}
          <path
            d="M64 102 L32 71 C23 62 23 46 34 38 C44 31 57 35 64 45 C71 35 84 31 94 38 C105 46 105 62 96 71 Z"
            style={{ fill: "var(--th-logo-heart)", stroke: "var(--th-logo-heart)" }}
            fillOpacity="0.16"
            strokeWidth="4.5"
            strokeLinejoin="round"
          />

          {/* Inner Accent Line */}
          <path
            d="M64 92 L40 69 C34 63 34 52 41 47 C47 42 55 44 61 52"
            style={{ stroke: "var(--th-logo-line)" }}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeOpacity="0.9"
          />

          {/* Lightning Bolt */}
          <polygon
            points="70,32 50,67 64,67 56,99 82,59 68,59"
            fill="url(#logoBolt)"
            style={{ stroke: "var(--th-logo-bolt-stroke)" }}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />

          {/* Status Micro-Dots */}
          <circle cx="24" cy="109" r="2.3" style={{ fill: "var(--th-p1)" }} />
          <circle cx="32" cy="109" r="2.3" style={{ fill: "var(--th-p2)" }} />
          <circle cx="40" cy="109" r="2.3" style={{ fill: "var(--th-accent)" }} />
        </svg>
      </div>

      <div className="flex flex-col text-right">
        <div className="flex items-center gap-2">
          <span
            className={`font-black tracking-tight text-[var(--th-text)] ${
              compact ? "text-lg leading-tight" : "text-3xl sm:text-4xl leading-none"
            }`}
          >
            أسئلة{" "}
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  "linear-gradient(to left, var(--th-p1), var(--th-p2))",
              }}
            >
              وزارية
            </span>
          </span>
        </div>
        {!compact && (
          <div className="mt-2 flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2 py-0.5 text-[11px] font-bold tracking-wider text-[var(--th-accent-text)]">
              ملف سري • ثنائي لحظي
            </span>
            <span className="text-[11px] font-bold text-[var(--th-p2-text)]">
              v2.0
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
