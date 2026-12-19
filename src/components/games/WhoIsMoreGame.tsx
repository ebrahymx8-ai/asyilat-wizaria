"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  HeartHandshake,
  Sparkles,
} from "lucide-react";
import {
  findQuestionById,
  getWhoIsMorePool,
} from "@/lib/questionEngine";
import { isSpicyAllowedForSection, resolveRoomSection } from "@/lib/sections";
import { SpicyBadge } from "@/components/SpicyBadge";
import {
  nextWhoIsMoreQuestion,
  revealWhoIsMoreNow,
  submitWhoIsMoreAnswer,
} from "@/lib/gameService";
import type { PlayerDoc, PlayerKey, RoomDoc, WhoIsMoreState } from "@/lib/types";

interface WhoIsMoreGameProps {
  roomCode: string;
  room: RoomDoc;
  playersList: PlayerDoc[];
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
}

export function WhoIsMoreGame({
  roomCode,
  room,
  playersList,
  myKey,
  hostName,
  guestName,
}: WhoIsMoreGameProps) {
  const [busy, setBusy] = useState(false);
  const state = room.gameState as WhoIsMoreState;
  const isHost = myKey === "p1";

  const roster = useMemo(() => {
    if (playersList.length >= 2) {
      return playersList.map((p, idx) => ({
        id: p.id ?? `p${idx + 1}`,
        name: p.name,
        role: p.role,
      }));
    }
    return [
      { id: "p1", name: hostName, role: "host" as const },
      { id: "p2", name: guestName, role: "guest" as const },
    ];
  }, [playersList, hostName, guestName]);

  const namesById = useMemo(() => {
    const map: Record<string, string> = {};
    roster.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [roster]);

  const section = resolveRoomSection(room);
  const pool = getWhoIsMorePool(section);
  const legacyIdx =
    state?.order && typeof state?.step === "number"
      ? state.order[state.step % state.order.length]
      : null;
  const questionItem = findQuestionById(
    pool,
    state?.currentQuestionId,
    legacyIdx
  );
  const questionText = questionItem.text;
  const isSpicy =
    isSpicyAllowedForSection(section) && Boolean(questionItem.spicy);
  const cycleNotice = state?.cycleNotice ?? null;

  const answers = state?.answers ?? {};
  const myAnswer = answers[myKey] ?? null;
  const votedCount = Object.values(answers).filter(Boolean).length;
  const revealed = state?.revealed ?? false;
  const matched = state?.matched ?? null;

  async function handleVote(choicePlayerId: PlayerKey) {
    if (myAnswer !== null || revealed || busy) return;
    setBusy(true);
    try {
      await submitWhoIsMoreAnswer(roomCode, myKey, choicePlayerId, {
        expectedPlayers: roster.length,
        playerNamesById: namesById,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRevealEarly() {
    if (!isHost || revealed || busy) return;
    setBusy(true);
    try {
      await revealWhoIsMoreNow(roomCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleNext() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await nextWhoIsMoreQuestion(roomCode);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-5">
      {/* Meta */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-p2-text)]">
            تصويت سري • مين أكثر؟
          </span>
          <h2 className="text-lg font-black text-[var(--th-text)]">
            اختبار التوافق
          </h2>
        </div>
        {isSpicy && <SpicyBadge compact />}
      </div>

      {cycleNotice && (
        <div className="rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3 py-1.5 text-center text-[11px] font-extrabold text-[var(--th-accent-text)]">
          {cycleNotice}
        </div>
      )}

      {/* Question Card */}
      <div
        className={`rounded-2xl border-2 p-5 text-center transition-colors ${
          isSpicy
            ? "border-[var(--th-p1)] bg-[var(--th-p1-soft)] glow-pink"
            : "border-[var(--th-p2-border)] bg-[var(--th-surface-alt)]"
        }`}
      >
        {isSpicy && (
          <div className="mb-3 flex justify-center">
            <SpicyBadge />
          </div>
        )}
        <p className="text-lg sm:text-xl font-black leading-relaxed text-[var(--th-text)]">
          {questionText}
        </p>
      </div>

      {/* Voting or Revealed Section */}
      {!revealed ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {roster.map((player, idx) => {
              const isPrimary = idx % 2 === 0;
              const isSelected = myAnswer === player.id;
              return (
                <button
                  key={player.id}
                  type="button"
                  disabled={myAnswer !== null || busy}
                  onClick={() => void handleVote(player.id)}
                  className={`flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 p-4 transition-all active:scale-95 ${
                    isSelected
                      ? isPrimary
                        ? "border-[var(--th-p1)] bg-[var(--th-p1-soft-strong)] glow-pink"
                        : "border-[var(--th-p2)] bg-[var(--th-p2-soft-strong)] glow-cyan"
                      : myAnswer !== null
                      ? "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-55"
                      : isPrimary
                      ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] hover:bg-[var(--th-p1-soft-strong)] cursor-pointer"
                      : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] hover:bg-[var(--th-p2-soft-strong)] cursor-pointer"
                  }`}
                >
                  <span
                    className={`text-[11px] font-bold ${
                      isPrimary
                        ? "text-[var(--th-p1-text)]"
                        : "text-[var(--th-p2-text)]"
                    }`}
                  >
                    {player.role === "host" ? "المضيف" : "لاعب"}
                  </span>
                  <span className="max-w-full truncate text-base font-black text-[var(--th-text)]">
                    {player.name}
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--th-accent-text)]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> اختيارك السري
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2.5 text-xs font-bold text-[var(--th-text-secondary)]">
            <EyeOff className="h-4 w-4 text-[var(--th-accent-text)]" />
            <span>
              صوّت {votedCount} من {roster.length} سراً — تنكشف الإجابات معاً
            </span>
          </div>

          {isHost && roster.length > 2 && votedCount >= 2 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRevealEarly()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-xs font-black text-[var(--th-accent-text)] transition active:scale-95"
            >
              <Eye className="h-4 w-4" />
              <span>كشف الإجابات الآن</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4 animate-fade-in-up">
          {/* Match Result Banner */}
          <div
            className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-center text-sm font-black ${
              matched
                ? "border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] text-[var(--th-accent-text)] glow-yellow"
                : "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-banner-text)]"
            }`}
          >
            {matched ? (
              <>
                <HeartHandshake className="h-5 w-5" />
                <span>اتفاق كامل بين الجميع! (+1 نقطة توافق) ⚡</span>
              </>
            ) : (
              <>
                <Sparkles className="h-5 w-5 text-[var(--th-p2-text)]" />
                <span>اختلفت الأصوات هذه المرة! يبيلها نقاش 😂</span>
              </>
            )}
          </div>

          {/* All Players' Revealed Choices */}
          <div className="grid grid-cols-2 gap-2.5">
            {roster.map((player, idx) => {
              const pickedId = answers[player.id];
              const pickedName = pickedId ? namesById[pickedId] || "—" : "لم يصوّت";
              const isPrimary = idx % 2 === 0;
              return (
                <div
                  key={player.id}
                  className={`rounded-2xl border p-3.5 text-center ${
                    isPrimary
                      ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)]"
                      : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)]"
                  }`}
                >
                  <p
                    className={`truncate text-[11px] font-bold ${
                      isPrimary
                        ? "text-[var(--th-p1-text)]"
                        : "text-[var(--th-p2-text)]"
                    }`}
                  >
                    اختيار {player.name}
                  </p>
                  <p className="mt-1 truncate text-base font-black text-[var(--th-text)]">
                    {pickedName}
                  </p>
                </div>
              );
            })}
          </div>

          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleNext()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-5 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-[0.98] glow-cyan"
            >
              <span>السؤال التالي</span>
              <ArrowLeft className="h-4 w-4" />
            </button>
          ) : (
            <p className="text-center text-xs font-bold text-[var(--th-text-muted)]">
              بانتظار {hostName} للانتقال للسؤال التالي...
            </p>
          )}
        </div>
      )}
    </section>
  );
}
