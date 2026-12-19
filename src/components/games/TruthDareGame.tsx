"use client";

import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Flame,
  Hand,
  MessageCircleHeart,
  Shuffle,
  SkipForward,
} from "lucide-react";
import { RoundTimer } from "@/components/RoundTimer";
import { SpicyBadge } from "@/components/SpicyBadge";
import {
  findQuestionById,
  getDarePool,
  getTruthPool,
} from "@/lib/questionEngine";
import { isSpicyAllowedForSection, resolveRoomSection } from "@/lib/sections";
import {
  completeTruthOrDareCard,
  drawTruthOrDareCard,
  skipTruthOrDareCard,
} from "@/lib/gameService";
import type { PlayerDoc, PlayerKey, RoomDoc, TruthDareState } from "@/lib/types";

interface TruthDareGameProps {
  roomCode: string;
  room: RoomDoc;
  playersList: PlayerDoc[];
  myKey: PlayerKey;
  hostName: string;
  guestName: string;
}

export function TruthDareGame({
  roomCode,
  room,
  playersList,
  myKey,
  hostName,
  guestName,
}: TruthDareGameProps) {
  const [busy, setBusy] = useState(false);
  const [dragOffset, setDragOffset] = useState(0);
  const pointerStartX = useRef<number | null>(null);

  const state = room.gameState as TruthDareState;
  const isHost = myKey === "p1";
  const isMyTurn = room.currentTurn === myKey;
  const orderedIds =
    playersList.length >= 2
      ? playersList.map((p, idx) => p.id ?? `p${idx + 1}`)
      : ["p1", "p2"];
  const activePlayerDoc = playersList.find((p) => p.id === room.currentTurn);
  const activePlayerName =
    activePlayerDoc?.name ||
    (room.currentTurn === "p1" ? hostName : guestName);
  const mySkips = state?.skipsRemaining?.[myKey] ?? 2;
  const p1Skips = state?.skipsRemaining?.p1 ?? 2;
  const p2Skips = state?.skipsRemaining?.p2 ?? 2;

  const section = resolveRoomSection(room);
  const truthPool = getTruthPool(section);
  const darePool = getDarePool(section);
  const hasCard = Boolean(
    state?.cardType &&
      (state?.currentQuestionId ||
        (typeof state?.cardIndex === "number" && state.cardIndex >= 0))
  );
  const activeItem =
    hasCard && state?.cardType === "truth"
      ? findQuestionById(truthPool, state.currentQuestionId, state.cardIndex)
      : hasCard && state?.cardType === "dare"
      ? findQuestionById(darePool, state.currentQuestionId, state.cardIndex)
      : null;
  const cardText = activeItem?.text ?? null;
  const isSpicy =
    isSpicyAllowedForSection(section) && Boolean(activeItem?.spicy);
  const cycleNotice = state?.cycleNotice ?? null;

  async function handleDraw(type: "truth" | "dare") {
    if (!isMyTurn || busy) return;
    setBusy(true);
    try {
      await drawTruthOrDareCard(roomCode, myKey, type);
    } finally {
      setBusy(false);
    }
  }

  async function handleDrawRandom() {
    const pick = Math.random() < 0.5 ? "truth" : "dare";
    await handleDraw(pick);
  }

  async function handleSkip() {
    if (!isMyTurn || !hasCard || mySkips <= 0 || busy) return;
    setBusy(true);
    try {
      await skipTruthOrDareCard(roomCode, myKey);
    } finally {
      setBusy(false);
    }
  }

  async function handleComplete() {
    if (!isMyTurn || !hasCard || busy) return;
    setBusy(true);
    try {
      await completeTruthOrDareCard(roomCode, myKey, orderedIds);
    } finally {
      setBusy(false);
    }
  }

  // Touch / Pointer swipe gesture on active card
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!isMyTurn || !hasCard || busy) return;
    pointerStartX.current = e.clientX;
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (pointerStartX.current === null) return;
    const dx = e.clientX - pointerStartX.current;
    setDragOffset(Math.max(-120, Math.min(120, dx)));
  }

  function onPointerUp() {
    if (pointerStartX.current === null) return;
    const dx = dragOffset;
    pointerStartX.current = null;
    setDragOffset(0);

    if (dx > 75) {
      void handleComplete();
    } else if (dx < -75 && mySkips > 0) {
      void handleSkip();
    }
  }

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header & Skip Counters */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-p1-text)]">
            بطاقات تفاعلية • صراحة أو تحدٍ
          </span>
          <h2 className="text-lg font-black text-[var(--th-text)]">
            صراحة أو تحدٍ خفيف
          </h2>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {playersList.length > 2 ? (
            <span className="rounded-lg border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-2.5 py-1 text-[var(--th-p1-banner-text)]">
              رصيد تخطيك:{" "}
              <strong className="cyber-num text-[var(--th-accent-text)]">
                {mySkips}/2
              </strong>
            </span>
          ) : (
            <>
              <span className="rounded-lg border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-2 py-1 text-[var(--th-p1-banner-text)]">
                تخطي {hostName}:{" "}
                <strong className="cyber-num text-[var(--th-accent-text)]">
                  {p1Skips}/2
                </strong>
              </span>
              <span className="rounded-lg border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2 py-1 text-[var(--th-p2-banner-text)]">
                تخطي {guestName}:{" "}
                <strong className="cyber-num text-[var(--th-accent-text)]">
                  {p2Skips}/2
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      {/* Active Turn Banner */}
      <div
        className={`rounded-2xl border px-4 py-2.5 text-center text-sm font-extrabold ${
          room.currentTurn === "p1"
            ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-banner-text)]"
            : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-banner-text)]"
        }`}
      >
        {isMyTurn
          ? hasCard
            ? "دورك الآن! نفّذ البطاقة أو اسحبها للتبديل"
            : "دورك الآن! اختر بطاقة صراحة أو تحدٍ"
          : `دور ${activePlayerName} الآن...`}
      </div>

      {/* Optional Synced Round Timer */}
      <RoundTimer
        roomCode={roomCode}
        timer={room.roundTimer}
        isHost={isHost}
        active={hasCard}
      />

      {/* Choice Stage OR Active Drawn Card */}
      {!hasCard ? (
        <div className="space-y-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={!isMyTurn || busy}
              onClick={() => handleDraw("truth")}
              className={`flex flex-col items-center justify-center gap-2.5 rounded-3xl border-2 px-4 py-7 transition-all ${
                isMyTurn
                  ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] hover:bg-[var(--th-p1-soft-strong)] active:scale-95 glow-pink cursor-pointer"
                  : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-60 cursor-default"
              }`}
            >
              <MessageCircleHeart className="h-9 w-9 text-[var(--th-p1)]" />
              <span className="text-lg font-black text-[var(--th-text)]">
                صراحة
              </span>
              <span className="text-[11px] font-bold text-[var(--th-p1-text)]">
                سؤال صادق من القلب
              </span>
            </button>

            <button
              type="button"
              disabled={!isMyTurn || busy}
              onClick={() => handleDraw("dare")}
              className={`flex flex-col items-center justify-center gap-2.5 rounded-3xl border-2 px-4 py-7 transition-all ${
                isMyTurn
                  ? "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] hover:bg-[var(--th-p2-soft-strong)] active:scale-95 glow-cyan cursor-pointer"
                  : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] opacity-60 cursor-default"
              }`}
            >
              <Flame className="h-9 w-9 text-[var(--th-p2)]" />
              <span className="text-lg font-black text-[var(--th-text)]">
                تحدٍ
              </span>
              <span className="text-[11px] font-bold text-[var(--th-p2-text)]">
                تحدٍ لطيف وسريع
              </span>
            </button>
          </div>

          {isMyTurn && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDrawRandom}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-xs font-black text-[var(--th-accent-text)] transition active:scale-[0.98]"
            >
              <Shuffle className="h-4 w-4" />
              <span>سحب عشوائي (فاجئني!)</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Swipeable Card */}
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            style={{
              transform: `translateX(${dragOffset}px) rotate(${
                dragOffset * 0.04
              }deg)`,
              touchAction: "pan-y",
            }}
            className={`relative select-none rounded-3xl border-2 p-6 text-center transition-transform duration-150 ${
              state.cardType === "truth"
                ? "border-[var(--th-p1)] bg-[var(--th-p1-soft)] glow-pink"
                : "border-[var(--th-p2)] bg-[var(--th-p2-soft)] glow-cyan"
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-border-subtle)] bg-[var(--th-surface-solid)] px-3.5 py-1 text-xs font-black">
                {state.cardType === "truth" ? (
                  <>
                    <MessageCircleHeart className="h-4 w-4 text-[var(--th-p1)]" />
                    <span className="text-[var(--th-p1-text)]">بطاقة صراحة</span>
                  </>
                ) : (
                  <>
                    <Flame className="h-4 w-4 text-[var(--th-p2)]" />
                    <span className="text-[var(--th-p2-text)]">بطاقة تحدٍ</span>
                  </>
                )}
              </div>
              {isSpicy && <SpicyBadge />}
            </div>

            <p className="mt-5 min-h-[96px] flex items-center justify-center text-lg sm:text-xl font-black leading-relaxed text-[var(--th-text)]">
              {cardText}
            </p>

            {isMyTurn && (
              <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] font-bold text-[var(--th-text-muted)]">
                <Hand className="h-3.5 w-3.5 text-[var(--th-accent-text)]" />
                <span>اسحب يميناً للتنفيذ • أو يساراً للتخطي</span>
              </div>
            )}
          </div>

          {/* Action Buttons for Active Turn Player */}
          {isMyTurn ? (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={handleComplete}
                className="flex items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-4 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-95 glow-cyan"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>تم التنفيذ (+1)</span>
              </button>

              <button
                type="button"
                disabled={busy || mySkips <= 0}
                onClick={handleSkip}
                className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-3.5 text-sm font-black transition active:scale-95 ${
                  mySkips > 0
                    ? "border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] text-[var(--th-accent-text)]"
                    : "border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] text-[var(--th-text-muted)] opacity-60 cursor-not-allowed"
                }`}
              >
                <SkipForward className="h-4 w-4" />
                <span>
                  {mySkips > 0 ? `تخطي (${mySkips} متبقي)` : "انتهى التخطي"}
                </span>
              </button>
            </div>
          ) : (
            <p className="text-center text-xs font-bold text-[var(--th-text-muted)]">
              شاهد {activePlayerName} وهو ينفذ البطاقة...
            </p>
          )}
        </div>
      )}

      {cycleNotice && (
        <div className="rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3 py-1.5 text-center text-[11px] font-extrabold text-[var(--th-accent-text)]">
          {cycleNotice}
        </div>
      )}

      {state?.lastAction && (
        <p className="text-center text-[11px] font-bold text-[var(--th-accent-text)]">
          {state.lastAction}
        </p>
      )}
    </section>
  );
}
