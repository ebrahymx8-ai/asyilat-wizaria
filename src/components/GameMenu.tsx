"use client";

import React from "react";
import { ChevronLeft, Crown, Lock, Sparkles } from "lucide-react";
import { GAMES_CATALOG, type GameMeta } from "@/lib/couplesData";
import type { GameMode } from "@/lib/types";

interface GameMenuProps {
  isHost: boolean;
  hostName: string;
  busy: boolean;
  onSelectGame: (mode: Exclude<GameMode, "menu">) => void;
}

const ACCENT_STYLES: Record<
  GameMeta["accent"],
  { border: string; badge: string }
> = {
  pink: {
    border: "border-[var(--th-p1-border)] hover:border-[var(--th-p1)]",
    badge:
      "bg-[var(--th-p1-soft)] text-[var(--th-p1-text)] border-[var(--th-p1-border)]",
  },
  cyan: {
    border: "border-[var(--th-p2-border)] hover:border-[var(--th-p2)]",
    badge:
      "bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] border-[var(--th-p2-border)]",
  },
  yellow: {
    border: "border-[var(--th-accent-border)] hover:border-[var(--th-accent)]",
    badge:
      "bg-[var(--th-accent-soft)] text-[var(--th-accent-text)] border-[var(--th-accent-border)]",
  },
};

export function GameMenu({
  isHost,
  hostName,
  busy,
  onSelectGame,
}: GameMenuProps) {
  return (
    <section className="space-y-4 animate-fade-in-up">
      {/* Header Banner */}
      <div
        className={`rounded-2xl border px-4 py-3.5 ${
          isHost
            ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)]"
            : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)]"
        }`}
      >
        <div className="flex items-center gap-2.5">
          {isHost ? (
            <Crown className="h-5 w-5 shrink-0 text-[var(--th-p1)]" />
          ) : (
            <Sparkles className="h-5 w-5 shrink-0 animate-pulse text-[var(--th-p2)]" />
          )}
          <div>
            <h2 className="text-base font-black text-[var(--th-text)]">
              {isHost
                ? "اختر اللعبة لفتحها للطرفين معاً"
                : `بانتظار ${hostName} لاختيار اللعبة...`}
            </h2>
            <p className="text-xs text-[var(--th-text-secondary)]">
              {isHost
                ? "بمجرد الضغط على أي لعبة ستظهر فوراً على شاشة شريكك."
                : "ستفتح اللعبة تلقائياً على شاشتك فور اختيارها من المضيف."}
            </p>
          </div>
        </div>
      </div>

      {/* 6 Interactive Games Grid */}
      <div className="grid grid-cols-1 gap-3">
        {GAMES_CATALOG.map((game) => {
          const style = ACCENT_STYLES[game.accent];
          return (
            <button
              key={game.id}
              type="button"
              disabled={!isHost || busy}
              onClick={() => isHost && onSelectGame(game.id)}
              className={`cyber-card group flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-right transition-all ${
                style.border
              } ${
                isHost
                  ? "active:scale-[0.985] cursor-pointer"
                  : "opacity-90 cursor-default"
              }`}
            >
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-2xl">
                  {game.emoji}
                </div>
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-black text-[var(--th-text)]">
                      {game.title}
                    </h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.badge}`}
                    >
                      {game.tag}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--th-text-secondary)]">
                    {game.subtitle}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                {isHost ? (
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] text-[var(--th-text)] transition group-hover:border-[var(--th-p2-border)] group-hover:text-[var(--th-p2-text)]">
                    <ChevronLeft className="h-5 w-5" />
                  </div>
                ) : (
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] text-[var(--th-text-muted)]">
                    <Lock className="h-4 w-4" />
                  </div>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
