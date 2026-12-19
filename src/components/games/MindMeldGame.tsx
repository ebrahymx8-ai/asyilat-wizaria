"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  EyeOff,
  HeartHandshake,
  Send,
  Sparkles,
} from "lucide-react";
import {
  findQuestionById,
  getMindMeldPool,
} from "@/lib/questionEngine";
import { isSpicyAllowedForSection, resolveRoomSection } from "@/lib/sections";
import { SpicyBadge } from "@/components/SpicyBadge";
import {
  awardMindMeldMatch,
  nextMindMeldQuestion,
  submitMindMeldAnswer,
} from "@/lib/gameService";
import type { MindMeldState, PlayerKey, RoomDoc } from "@/lib/types";

interface MindMeldGameProps {
  roomCode: string;
  room: RoomDoc;
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
}

export function MindMeldGame({
  roomCode,
  room,
  myKey,
  hostName,
  guestName,
}: MindMeldGameProps) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  const state = room.gameState as MindMeldState;
  const isHost = myKey === "p1";
  const otherKey: PlayerKey = myKey === "p1" ? "p2" : "p1";

  const section = resolveRoomSection(room);
  const pool = getMindMeldPool(section);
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
  const pointAwarded = state?.pointAwarded ?? false;

  useEffect(() => {
    setDraft("");
  }, [questionItem.id]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || myAnswer !== null || revealed || busy) return;
    setBusy(true);
    try {
      await submitMindMeldAnswer(roomCode, myKey, draft);
    } finally {
      setBusy(false);
    }
  }

  async function handleAwardMatch() {
    if (!isHost || !revealed || pointAwarded || busy) return;
    setBusy(true);
    try {
      await awardMindMeldMatch(roomCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleNext() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await nextMindMeldQuestion(roomCode);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-accent-text)]">
            قراءة أفكار • تخمين الإجابة
          </span>
          <h2 className="text-lg font-black text-[var(--th-text)]">
            تخاطر ثنائي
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
            : "border-[var(--th-accent-border)] bg-[var(--th-surface-alt)]"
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

      {/* Answer Entry vs Revealed Answers */}
      {!revealed ? (
        <div className="space-y-4">
          {myAnswer === null ? (
            <form onSubmit={handleSubmit} className="space-y-3">
              <textarea
                rows={3}
                maxLength={140}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="اكتب إجابتك هنا سراً..."
                className="w-full resize-none rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] p-4 text-base font-bold text-[var(--th-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-p2)] focus:outline-none focus:ring-2 focus:ring-[var(--th-p2)]/25"
              />
              <button
                type="submit"
                disabled={!draft.trim() || busy}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-5 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-[0.98] disabled:opacity-50 glow-cyan"
              >
                <Send className="h-4 w-4" />
                <span>إرسال الإجابة سراً</span>
              </button>
            </form>
          ) : (
            <div className="rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] p-4 text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--th-p2-text)]">
                <CheckCircle2 className="h-4 w-4" />
                <span>تم إرسال إجابتك السرية</span>
              </div>
              <p className="text-sm font-bold text-[var(--th-text)]">
                «{myAnswer}»
              </p>
            </div>
          )}

          {/* Partner Live Status */}
          <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2.5 text-xs font-bold text-[var(--th-text-secondary)]">
            <EyeOff className="h-4 w-4 text-[var(--th-accent-text)]" />
            {partnerAnswer !== null ? (
              <span>
                {otherKey === "p1" ? hostName : guestName} أرسل إجابته سراً!
                بانتظار إجابتك للانكشاف ⚡
              </span>
            ) : (
              <span className="animate-pulse">
                بانتظار كتابة إجابة {otherKey === "p1" ? hostName : guestName}...
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4 animate-fade-in-up">
          {/* Revealed Answers Cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] p-4">
              <p className="text-xs font-black text-[var(--th-p1-text)]">
                إجابة {hostName}
              </p>
              <p className="mt-2 text-base font-extrabold leading-relaxed text-[var(--th-text)]">
                {state.answers.p1}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] p-4">
              <p className="text-xs font-black text-[var(--th-p2-text)]">
                إجابة {guestName}
              </p>
              <p className="mt-2 text-base font-extrabold leading-relaxed text-[var(--th-text)]">
                {state.answers.p2}
              </p>
            </div>
          </div>

          {pointAwarded && (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-sm font-black text-[var(--th-accent-text)] glow-yellow">
              <Sparkles className="h-5 w-5" />
              <span>تم احتساب نقطة توافق! تفكيركم واحد 💖</span>
            </div>
          )}

          {/* Host Controls: Award Match Point + Next Question */}
          {isHost ? (
            <div className="space-y-2.5">
              {!pointAwarded && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleAwardMatch}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-accent)] px-5 py-3.5 text-sm font-black text-[var(--th-accent-on)] transition active:scale-[0.98] glow-yellow"
                >
                  <HeartHandshake className="h-5 w-5" />
                  <span>احتساب نقطة توافق (+1)</span>
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleNext}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-5 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-[0.98] glow-cyan"
              >
                <span>السؤال التالي</span>
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <p className="text-center text-xs font-bold text-[var(--th-text-muted)]">
              {pointAwarded
                ? `بانتظار ${hostName} لفتح السؤال التالي...`
                : `يمكن لـ ${hostName} احتساب نقطة توافق أو الانتقال للسؤال التالي...`}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
