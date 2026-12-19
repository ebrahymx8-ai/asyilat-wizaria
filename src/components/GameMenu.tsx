"use client";

import React from "react";
import { ChevronLeft, Crown, Lock, Sparkles, Users, UserX } from "lucide-react";
import { getAvailableGames, type GameMeta } from "@/lib/couplesData";
import type { SectionId } from "@/lib/sections";
import type { GameMode, PlayerDoc, PlayerKey } from "@/lib/types";

interface GameMenuProps {
  isHost: boolean;
  hostName: string;
  section: SectionId;
  playerCount: number;
  playersList?: PlayerDoc[];
  busy: boolean;
  onSelectGame: (mode: Exclude<GameMode, "menu">) => void;
  onRequestKickPlayer?: (playerId: PlayerKey, playerName: string) => void;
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
  section,
  playerCount,
  playersList = [],
  busy,
  onSelectGame,
  onRequestKickPlayer,
}: GameMenuProps) {
  const games = getAvailableGames(section, playerCount);
  const isGroupOnly = section !== "couples" && playerCount > 2;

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
                ? "اختر اللعبة لفتحها للجميع معاً"
                : `بانتظار ${hostName} لاختيار اللعبة...`}
            </h2>
            <p className="text-xs text-[var(--th-text-secondary)]">
              {isHost
                ? "بمجرد الضغط على أي لعبة ستظهر فوراً على شاشات جميع اللاعبين."
                : "ستفتح اللعبة تلقائياً على شاشتك فور اختيارها من المضيف."}
            </p>
          </div>
        </div>
      </div>

      {/* Lobby Players List (with Host-Only Kick Controls beside other players) */}
      {playersList.length > 0 && (
        <div className="cyber-card rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-black text-[var(--th-text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <Users className="h-4 w-4 text-[var(--th-p2-text)]" />
              <span>اللاعبون في الغرفة ({playersList.length})</span>
            </span>
            {isHost && (
              <span className="text-[10px] font-bold text-[var(--th-text-muted)]">
                إدارة المضيف
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {playersList.map((player) => {
              const pid = player.id ?? "";
              const isPlayerHost = pid === "p1" || player.role === "host";
              const presence = player.presence ?? "online";
              const dotClass =
                presence === "away"
                  ? "bg-orange-500 animate-pulse"
                  : presence === "left"
                  ? "bg-rose-500"
                  : "bg-emerald-500 animate-pulse";
              return (
                <div
                  key={pid}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-black ${
                    presence === "left"
                      ? "border-rose-500/40 bg-rose-500/10 text-[var(--th-text-muted)]"
                      : presence === "away"
                      ? "border-orange-500/50 bg-orange-500/10 text-[var(--th-text)]"
                      : isPlayerHost
                      ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-text)]"
                      : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text)]"
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                  {isPlayerHost && <Crown className="h-3.5 w-3.5" />}
                  <span>{player.name}</span>
                  {presence === "away" && (
                    <span className="text-[10px] font-extrabold text-orange-500">
                      (خارج التطبيق)
                    </span>
                  )}
                  {presence === "left" && (
                    <span className="text-[10px] font-extrabold text-rose-500">
                      (غادر)
                    </span>
                  )}
                  {isHost && !isPlayerHost && onRequestKickPlayer && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onRequestKickPlayer(pid, player.name)}
                      title={`طرد ${player.name}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-black text-rose-500 transition hover:bg-rose-600 hover:text-white active:scale-90 disabled:opacity-50"
                    >
                      <UserX className="h-3 w-3" />
                      <span>طرد</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Group Mode Auto-Filter Notice when > 2 Players */}
      {isGroupOnly && (
        <div className="flex items-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3.5 py-2.5 text-xs font-extrabold text-[var(--th-accent-text)]">
          <Users className="h-4 w-4 shrink-0" />
          <span>
            الوضع الجماعي مفعّل ({playerCount} لاعبين) — تم إخفاء ألعاب الشخصين
            تلقائياً وإظهار الألعاب الجماعية فقط.
          </span>
        </div>
      )}

      {/* Available Games Grid */}
      <div className="grid grid-cols-1 gap-3">
        {games.map((game) => {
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
