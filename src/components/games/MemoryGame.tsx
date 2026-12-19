"use client";

import React, { useEffect, useState } from "react";
import { Award, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { RoundTimer } from "@/components/RoundTimer";
import { MEMORY_SYMBOLS } from "@/lib/couplesData";
import {
  flipMemoryCard,
  resetCurrentRound,
  resolveMemoryMismatch,
} from "@/lib/gameService";
import type { MemoryGameState, PlayerKey, RoomDoc } from "@/lib/types";

interface MemoryGameProps {
  roomCode: string;
  room: RoomDoc;
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
  onOpenSummary?: () => void;
}

const SYMBOL_MAP = new Map(MEMORY_SYMBOLS.map((s) => [s.id, s]));

export function MemoryGame({
  roomCode,
  room,
  myKey,
  hostName,
  guestName,
  onOpenSummary,
}: MemoryGameProps) {
  const [busy, setBusy] = useState(false);
  const state = room.gameState as MemoryGameState;
  const cards = state?.cards ?? [];
  const flippedIndices = state?.flippedIndices ?? [];
  const locked = state?.locked ?? false;
  const finished = state?.finished ?? false;
  const pairScores = state?.pairScores ?? { p1: 0, p2: 0 };

  const isHost = myKey === "p1";
  const isMyTurn = room.currentTurn === myKey && !finished;
  const turnName = room.currentTurn === "p1" ? hostName : guestName;

  useEffect(() => {
    if (!locked || finished) return;
    const delay = room.currentTurn === myKey ? 1050 : isHost ? 2400 : null;
    if (delay === null) return;

    const timer = window.setTimeout(() => {
      void resolveMemoryMismatch(roomCode);
    }, delay);

    return () => window.clearTimeout(timer);
  }, [locked, finished, room.currentTurn, myKey, isHost, roomCode]);

  async function handleCardTap(index: number) {
    if (!isMyTurn || locked || busy) return;
    const card = cards[index];
    if (!card || card.matchedBy !== null) return;
    if (flippedIndices.includes(index)) return;

    setBusy(true);
    try {
      await flipMemoryCard(roomCode, myKey, index);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestart() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await resetCurrentRound(roomCode, room);
    } finally {
      setBusy(false);
    }
  }

  const winnerText =
    pairScores.p1 > pairScores.p2
      ? `فاز ${hostName} في جولة الذاكرة! 🏆`
      : pairScores.p2 > pairScores.p1
      ? `فاز ${guestName} في جولة الذاكرة! 🏆`
      : "تعادل رهيب في الذاكرة! ⚡";

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header & Pair Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-p2-text)]">
            شبكة 4×4 • ذاكرة سريعة
          </span>
          <h2 className="text-lg font-black text-[var(--th-text)]">
            تطابق الرموز
          </h2>
        </div>

        <div className="flex items-center gap-1.5 text-xs font-black">
          <span className="rounded-lg border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-2.5 py-1 text-[var(--th-p1-text)]">
            {hostName}: <span className="cyber-num">{pairScores.p1}</span>
          </span>
          <span className="rounded-lg border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-1 text-[var(--th-p2-text)]">
            {guestName}: <span className="cyber-num">{pairScores.p2}</span>
          </span>
        </div>
      </div>

      {/* Turn / Finish Status */}
      {finished ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-center text-sm font-black text-[var(--th-accent-text)] glow-yellow">
          <Trophy className="h-5 w-5" />
          <span>{winnerText}</span>
        </div>
      ) : (
        <div
          className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-center text-sm font-extrabold ${
            room.currentTurn === "p1"
              ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-banner-text)]"
              : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-banner-text)]"
          }`}
        >
          <Sparkles className="h-4 w-4 text-[var(--th-accent-text)]" />
          <span>
            {locked
              ? "غير متطابق! تُغلق البطاقتان..."
              : isMyTurn
              ? "دورك الآن! افتح بطاقتين متطابقتين"
              : `دور ${turnName} الآن...`}
          </span>
        </div>
      )}

      {/* Optional Synced Round Timer */}
      <RoundTimer
        roomCode={roomCode}
        timer={room.roundTimer}
        isHost={isHost}
        active={!finished}
      />

      {/* 4x4 Memory Card Grid */}
      <div
        dir="ltr"
        className="mx-auto grid max-w-[360px] grid-cols-4 gap-2 sm:gap-2.5"
      >
        {cards.map((card, idx) => {
          const isFlipped = flippedIndices.includes(idx);
          const isMatched = card.matchedBy !== null;
          const isOpen = isFlipped || isMatched;
          const sym = SYMBOL_MAP.get(card.symbolId);
          const canTap = isMyTurn && !locked && !isOpen && !busy;

          return (
            <button
              key={card.id}
              type="button"
              disabled={!canTap}
              onClick={() => handleCardTap(idx)}
              aria-label={
                isOpen ? sym?.label ?? "بطاقة مفتوحة" : `بطاقة ${idx + 1}`
              }
              className={`aspect-square flex flex-col items-center justify-center rounded-2xl border-2 text-2xl sm:text-3xl transition-all duration-200 ${
                card.matchedBy === "p1"
                  ? "border-[var(--th-p1)] bg-[var(--th-p1-soft-strong)] glow-pink"
                  : card.matchedBy === "p2"
                  ? "border-[var(--th-p2)] bg-[var(--th-p2-soft-strong)] glow-cyan"
                  : isFlipped
                  ? "border-[var(--th-accent)] bg-[var(--th-accent-soft)] scale-[1.03] glow-yellow"
                  : canTap
                  ? "border-[var(--th-border)] bg-[var(--th-surface-alt)] hover:border-[var(--th-p2)] hover:bg-[var(--th-surface-muted)] active:scale-95 cursor-pointer"
                  : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-80 cursor-default"
              }`}
            >
              {isOpen ? (
                <span className="select-none">{sym?.icon ?? "⚡"}</span>
              ) : (
                <span className="text-base font-black tracking-widest text-[var(--th-p2-text)] opacity-65">
                  ?
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Host Reset & Summary on Finish */}
      {finished && (
        <div className="space-y-2.5">
          {isHost && (
            <button
              type="button"
              disabled={busy}
              onClick={handleRestart}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-accent)] px-5 py-3.5 text-sm font-black text-[var(--th-accent-on)] transition active:scale-[0.98] glow-yellow"
            >
              <RotateCcw className="h-4 w-4" />
              <span>خلط بطاقات جولة جديدة</span>
            </button>
          )}

          {onOpenSummary && (
            <button
              type="button"
              onClick={onOpenSummary}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-5 py-3 text-sm font-black text-[var(--th-p1-text)] transition active:scale-[0.98]"
            >
              <Award className="h-4 w-4" />
              <span>عرض ملخص الجلسة</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}
