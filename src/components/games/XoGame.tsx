"use client";

import React, { useState } from "react";
import { Award, RotateCcw, Trophy } from "lucide-react";
import { playXoMove, resetCurrentRound } from "@/lib/gameService";
import type { PlayerKey, RoomDoc, XoGameState } from "@/lib/types";

interface XoGameProps {
  roomCode: string;
  room: RoomDoc;
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
  onOpenSummary?: () => void;
}

export function XoGame({
  roomCode,
  room,
  myKey,
  hostName,
  guestName,
  onOpenSummary,
}: XoGameProps) {
  const [submitting, setSubmitting] = useState(false);
  const state = room.gameState as XoGameState;
  const board = state?.board ?? Array(9).fill(null);
  const winner = state?.winner ?? null;
  const winningLine = state?.winningLine ?? null;
  const isHost = myKey === "p1";
  const isMyTurn = room.currentTurn === myKey && winner === null;

  async function handleCellClick(idx: number) {
    if (!isMyTurn || board[idx] !== null || submitting) return;
    setSubmitting(true);
    try {
      await playXoMove(roomCode, myKey, idx);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleQuickReset() {
    if (!isHost || submitting) return;
    setSubmitting(true);
    try {
      await resetCurrentRound(roomCode, room);
    } finally {
      setSubmitting(false);
    }
  }

  const turnName = room.currentTurn === "p1" ? hostName : guestName;
  const winnerName =
    winner === "p1" ? hostName : winner === "p2" ? guestName : null;

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header & Turn Status */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-accent-text)]">
            الجولة #{state?.roundNumber ?? 1}
          </span>
          <h2 className="text-lg font-black text-[var(--th-text)]">
            تحدي XO النيون
          </h2>
        </div>

        <div className="flex items-center gap-1.5 text-xs font-black">
          <span className="rounded-lg border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-2.5 py-1 text-[var(--th-p1-text)]">
            X {hostName}
          </span>
          <span className="rounded-lg border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-1 text-[var(--th-p2-text)]">
            O {guestName}
          </span>
        </div>
      </div>

      {/* Turn / Result Banner */}
      {winner ? (
        <div
          className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-center font-black ${
            winner === "draw"
              ? "border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] text-[var(--th-accent-text)]"
              : winner === "p1"
              ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-text)] glow-pink"
              : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] glow-cyan"
          }`}
        >
          <Trophy className="h-5 w-5" />
          <span>
            {winner === "draw"
              ? "تعادل! عقولكم بنفس المستوى ⚡"
              : `فاز ${winnerName} بالجولة! (+1 نقطة)`}
          </span>
        </div>
      ) : (
        <div
          className={`rounded-2xl border px-4 py-2.5 text-center text-sm font-extrabold transition-colors ${
            room.currentTurn === "p1"
              ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-banner-text)]"
              : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-banner-text)]"
          }`}
        >
          {isMyTurn ? (
            <span>
              دورك الآن! اضغط على أي خانة فارغة ({myKey === "p1" ? "X" : "O"})
            </span>
          ) : (
            <span>بانتظار حركة {turnName}...</span>
          )}
        </div>
      )}

      {/* 3x3 Board */}
      <div
        dir="ltr"
        className="mx-auto grid aspect-square max-w-[320px] grid-cols-3 gap-2.5 sm:gap-3"
      >
        {board.map((cell, idx) => {
          const isWinCell = winningLine?.includes(idx) ?? false;
          const canPlay = isMyTurn && cell === null;

          return (
            <button
              key={idx}
              type="button"
              disabled={!canPlay || submitting}
              onClick={() => handleCellClick(idx)}
              aria-label={`خانة ${idx + 1}`}
              className={`relative flex items-center justify-center rounded-2xl border-2 text-5xl font-black transition-all duration-150 ${
                isWinCell && cell === "p1"
                  ? "border-[var(--th-p1)] bg-[var(--th-p1-soft-strong)] glow-pink scale-[1.03]"
                  : isWinCell && cell === "p2"
                  ? "border-[var(--th-p2)] bg-[var(--th-p2-soft-strong)] glow-cyan scale-[1.03]"
                  : cell === "p1"
                  ? "border-[var(--th-p1-border)] bg-[var(--th-surface-alt)]"
                  : cell === "p2"
                  ? "border-[var(--th-p2-border)] bg-[var(--th-surface-alt)]"
                  : canPlay
                  ? "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] hover:border-[var(--th-accent-border)] hover:bg-[var(--th-surface-muted)] active:scale-95 cursor-pointer"
                  : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-75 cursor-default"
              }`}
            >
              {cell === "p1" && (
                <span className="text-[var(--th-p1)] text-glow-pink">X</span>
              )}
              {cell === "p2" && (
                <span className="text-[var(--th-p2)] text-glow-cyan">O</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Host-only Quick Reset + Summary Button on Round End */}
      {winner !== null && (
        <div className="space-y-2.5">
          {isHost ? (
            <button
              type="button"
              onClick={handleQuickReset}
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-accent)] px-5 py-3.5 text-sm font-black text-[var(--th-accent-on)] transition active:scale-[0.98] glow-yellow"
            >
              <RotateCcw className="h-4 w-4" />
              <span>جولة جديدة سريعة</span>
            </button>
          ) : (
            <p className="text-center text-xs font-bold text-[var(--th-text-muted)]">
              بانتظار {hostName} لبدء الجولة التالية...
            </p>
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
