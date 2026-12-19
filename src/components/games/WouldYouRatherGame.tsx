"use client";

import React, { useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  EyeOff,
  HeartHandshake,
  Zap,
} from "lucide-react";
import {
  findDilemmaById,
  getWouldYouRatherPool,
} from "@/lib/questionEngine";
import { isSpicyAllowedForSection, resolveRoomSection } from "@/lib/sections";
import { SpicyBadge } from "@/components/SpicyBadge";
import {
  nextWouldYouRatherQuestion,
  submitWouldYouRatherAnswer,
} from "@/lib/gameService";
import type { PlayerKey, RoomDoc, WouldYouRatherState } from "@/lib/types";

interface WouldYouRatherGameProps {
  roomCode: string;
  room: RoomDoc;
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
}

export function WouldYouRatherGame({
  roomCode,
  room,
  myKey,
  hostName,
  guestName,
}: WouldYouRatherGameProps) {
  const [busy, setBusy] = useState(false);
  const state = room.gameState as WouldYouRatherState;
  const isHost = myKey === "p1";
  const otherKey: PlayerKey = myKey === "p1" ? "p2" : "p1";

  const section = resolveRoomSection(room);
  const pool = getWouldYouRatherPool(section);
  const legacyIdx =
    state?.order && typeof state?.step === "number"
      ? state.order[state.step % state.order.length]
      : null;
  const item = findDilemmaById(pool, state?.currentQuestionId, legacyIdx);
  const isSpicy = isSpicyAllowedForSection(section) && Boolean(item.spicy);
  const cycleNotice = state?.cycleNotice ?? null;

  const myAnswer = state?.answers?.[myKey] ?? null;
  const partnerAnswer = state?.answers?.[otherKey] ?? null;
  const revealed = state?.revealed ?? false;
  const matched = state?.matched ?? null;

  async function handleChoose(choice: "A" | "B") {
    if (myAnswer !== null || revealed || busy) return;
    setBusy(true);
    try {
      await submitWouldYouRatherAnswer(roomCode, myKey, choice);
    } finally {
      setBusy(false);
    }
  }

  async function handleNext() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await nextWouldYouRatherQuestion(roomCode);
    } finally {
      setBusy(false);
    }
  }

  const p1ChoseA = revealed && state.answers.p1 === "A";
  const p2ChoseA = revealed && state.answers.p2 === "A";
  const p1ChoseB = revealed && state.answers.p1 === "B";
  const p2ChoseB = revealed && state.answers.p2 === "B";

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-accent-text)]">
            تصويت سري • وش تختار؟
          </span>
          <h2 className="text-lg font-black text-[var(--th-text)]">
            لو خيروك الثنائي
          </h2>
        </div>
        {isSpicy && <SpicyBadge compact />}
      </div>

      {cycleNotice && (
        <div className="rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3 py-1.5 text-center text-[11px] font-extrabold text-[var(--th-accent-text)]">
          {cycleNotice}
        </div>
      )}

      {/* Option A Card (P1 Accent) */}
      <button
        type="button"
        disabled={myAnswer !== null || revealed || busy}
        onClick={() => handleChoose("A")}
        className={`relative w-full rounded-2xl border-2 p-5 text-right transition-all ${
          myAnswer === "A" && !revealed
            ? "border-[var(--th-p1)] bg-[var(--th-p1-soft-strong)] glow-pink"
            : revealed && (p1ChoseA || p2ChoseA)
            ? "border-[var(--th-p1)] bg-[var(--th-p1-soft)] glow-pink"
            : myAnswer !== null || revealed
            ? "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-65"
            : "border-[var(--th-p1-border)] bg-[var(--th-surface-alt)] hover:border-[var(--th-p1)] hover:bg-[var(--th-p1-soft)] active:scale-[0.985] cursor-pointer"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-lg border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-2.5 py-0.5 text-xs font-black text-[var(--th-p1-text)]">
            الخيار الأول
          </span>
          {myAnswer === "A" && !revealed && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--th-accent-text)]">
              <CheckCircle2 className="h-4 w-4" /> اختيارك السري
            </span>
          )}
        </div>
        <p className="mt-3 text-base sm:text-lg font-extrabold leading-relaxed text-[var(--th-text)]">
          {item.optionA}
        </p>

        {revealed && (p1ChoseA || p2ChoseA) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {p1ChoseA && (
              <span className="rounded-full bg-[var(--th-p1)] px-3 py-1 text-xs font-black text-[var(--th-p1-on)]">
                {hostName}
              </span>
            )}
            {p2ChoseA && (
              <span className="rounded-full bg-[var(--th-p2)] px-3 py-1 text-xs font-black text-[var(--th-p2-on)]">
                {guestName}
              </span>
            )}
          </div>
        )}
      </button>

      {/* OR Divider */}
      <div className="flex items-center gap-3">
        <div
          className="h-px flex-1 opacity-40"
          style={{
            background:
              "linear-gradient(to left, var(--th-p1), transparent)",
          }}
        />
        <span className="rounded-full border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3 py-0.5 text-xs font-black text-[var(--th-accent-text)]">
          أو
        </span>
        <div
          className="h-px flex-1 opacity-40"
          style={{
            background:
              "linear-gradient(to right, var(--th-p2), transparent)",
          }}
        />
      </div>

      {/* Option B Card (P2 Accent) */}
      <button
        type="button"
        disabled={myAnswer !== null || revealed || busy}
        onClick={() => handleChoose("B")}
        className={`relative w-full rounded-2xl border-2 p-5 text-right transition-all ${
          myAnswer === "B" && !revealed
            ? "border-[var(--th-p2)] bg-[var(--th-p2-soft-strong)] glow-cyan"
            : revealed && (p1ChoseB || p2ChoseB)
            ? "border-[var(--th-p2)] bg-[var(--th-p2-soft)] glow-cyan"
            : myAnswer !== null || revealed
            ? "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-65"
            : "border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] hover:border-[var(--th-p2)] hover:bg-[var(--th-p2-soft)] active:scale-[0.985] cursor-pointer"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-lg border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-0.5 text-xs font-black text-[var(--th-p2-text)]">
            الخيار الثاني
          </span>
          {myAnswer === "B" && !revealed && (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[var(--th-accent-text)]">
              <CheckCircle2 className="h-4 w-4" /> اختيارك السري
            </span>
          )}
        </div>
        <p className="mt-3 text-base sm:text-lg font-extrabold leading-relaxed text-[var(--th-text)]">
          {item.optionB}
        </p>

        {revealed && (p1ChoseB || p2ChoseB) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {p1ChoseB && (
              <span className="rounded-full bg-[var(--th-p1)] px-3 py-1 text-xs font-black text-[var(--th-p1-on)]">
                {hostName}
              </span>
            )}
            {p2ChoseB && (
              <span className="rounded-full bg-[var(--th-p2)] px-3 py-1 text-xs font-black text-[var(--th-p2-on)]">
                {guestName}
              </span>
            )}
          </div>
        )}
      </button>

      {/* Footer Status or Next */}
      {!revealed ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2.5 text-xs font-bold text-[var(--th-text-secondary)]">
          <EyeOff className="h-4 w-4 text-[var(--th-accent-text)]" />
          {myAnswer === null ? (
            partnerAnswer !== null ? (
              <span>
                {otherKey === "p1" ? hostName : guestName} صوّت سراً! اختر الآن
                لتنكشف النتيجة
              </span>
            ) : (
              <span>صوّت سراً على اختيارك المفضل</span>
            )
          ) : (
            <span className="animate-pulse text-[var(--th-p2-text)]">
              تم قفل تصويتك ✓ بانتظار {otherKey === "p1" ? hostName : guestName}...
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-3 animate-fade-in-up">
          <div
            className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-center text-sm font-black ${
              matched
                ? "border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] text-[var(--th-accent-text)] glow-yellow"
                : "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-banner-text)]"
            }`}
          >
            {matched ? (
              <>
                <HeartHandshake className="h-5 w-5" />
                <span>نفس الذوق تماماً! (+1 نقطة توافق)</span>
              </>
            ) : (
              <>
                <Zap className="h-5 w-5 text-[var(--th-p2-text)]" />
                <span>كل واحد له جوّه المختلف!</span>
              </>
            )}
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
              بانتظار {hostName} لفتح السؤال التالي...
            </p>
          )}
        </div>
      )}
    </section>
  );
}
