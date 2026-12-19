"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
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
  submitWhoIsMoreAnswer,
} from "@/lib/gameService";
import type { PlayerKey, RoomDoc, WhoIsMoreState } from "@/lib/types";

interface WhoIsMoreGameProps {
  roomCode: string;
  room: RoomDoc;
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
}

export function WhoIsMoreGame({
  roomCode,
  room,
  myKey,
  hostName,
  guestName,
}: WhoIsMoreGameProps) {
  const [busy, setBusy] = useState(false);
  const state = room.gameState as WhoIsMoreState;
  const isHost = myKey === "p1";
  const otherKey: PlayerKey = myKey === "p1" ? "p2" : "p1";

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

  const myAnswer = state?.answers?.[myKey] ?? null;
  const partnerAnswer = state?.answers?.[otherKey] ?? null;
  const revealed = state?.revealed ?? false;
  const matched = state?.matched ?? null;

  async function handleVote(choice: PlayerKey) {
    if (myAnswer !== null || revealed || busy) return;
    setBusy(true);
    try {
      await submitWhoIsMoreAnswer(roomCode, myKey, choice, {
        hostName,
        guestName,
      });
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

  const labelFor = (k: PlayerKey | null) =>
    k === "p1" ? hostName : k === "p2" ? guestName : "—";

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
            <button
              type="button"
              disabled={myAnswer !== null || busy}
              onClick={() => handleVote("p1")}
              className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 p-4 transition-all active:scale-95 ${
                myAnswer === "p1"
                  ? "border-[var(--th-p1)] bg-[var(--th-p1-soft-strong)] glow-pink"
                  : myAnswer !== null
                  ? "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-55"
                  : "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] hover:bg-[var(--th-p1-soft-strong)] cursor-pointer"
              }`}
            >
              <span className="text-xs font-bold text-[var(--th-p1-text)]">
                المضيف
              </span>
              <span className="text-base font-black text-[var(--th-text)]">
                {hostName}
              </span>
              {myAnswer === "p1" && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--th-accent-text)]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> اختيارك السري
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={myAnswer !== null || busy}
              onClick={() => handleVote("p2")}
              className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 p-4 transition-all active:scale-95 ${
                myAnswer === "p2"
                  ? "border-[var(--th-p2)] bg-[var(--th-p2-soft-strong)] glow-cyan"
                  : myAnswer !== null
                  ? "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-55"
                  : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] hover:bg-[var(--th-p2-soft-strong)] cursor-pointer"
              }`}
            >
              <span className="text-xs font-bold text-[var(--th-p2-text)]">
                الضيف
              </span>
              <span className="text-base font-black text-[var(--th-text)]">
                {guestName}
              </span>
              {myAnswer === "p2" && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--th-accent-text)]">
                  <CheckCircle2 className="h-3.5 w-3.5" /> اختيارك السري
                </span>
              )}
            </button>
          </div>

          {/* Partner Secret Status */}
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2.5 text-xs font-bold text-[var(--th-text-secondary)]">
            <EyeOff className="h-4 w-4 text-[var(--th-accent-text)]" />
            {myAnswer === null ? (
              partnerAnswer !== null ? (
                <span>
                  {labelFor(otherKey)} صوّت سراً! دورك تختار لتنكشف النتيجة 👀
                </span>
              ) : (
                <span>اختر سراً — لن تظهر الإجابات حتى يصوّت الطرفان معاً</span>
              )
            ) : (
              <span className="animate-pulse text-[var(--th-p2-text)]">
                تم قفل اختيارك السري ✓ بانتظار تصويت {labelFor(otherKey)}...
              </span>
            )}
          </div>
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
                <span>تطابق مثالي! (+1 نقطة توافق) ⚡</span>
              </>
            ) : (
              <>
                <Sparkles className="h-5 w-5 text-[var(--th-p2-text)]" />
                <span>اختلفتم هذه المرة! يبيلها نقاش 😂</span>
              </>
            )}
          </div>

          {/* Side-by-side Revealed Answers */}
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] p-3.5 text-center">
              <p className="text-[11px] font-bold text-[var(--th-p1-text)]">
                اختيار {hostName}
              </p>
              <p className="mt-1 text-lg font-black text-[var(--th-text)]">
                {labelFor(state.answers.p1)}
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] p-3.5 text-center">
              <p className="text-[11px] font-bold text-[var(--th-p2-text)]">
                اختيار {guestName}
              </p>
              <p className="mt-1 text-lg font-black text-[var(--th-text)]">
                {labelFor(state.answers.p2)}
              </p>
            </div>
          </div>

          {isHost ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleNext}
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
