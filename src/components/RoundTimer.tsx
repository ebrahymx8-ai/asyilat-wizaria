"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, RotateCcw, Timer } from "lucide-react";
import { restartRoundTimer, setRoundTimerDuration } from "@/lib/gameService";
import type { RoundTimerState, TimerDuration } from "@/lib/types";

interface RoundTimerProps {
  roomCode: string;
  timer?: RoundTimerState;
  isHost: boolean;
  active: boolean;
}

const TIMER_OPTIONS: { value: TimerDuration; label: string }[] = [
  { value: 0, label: "إيقاف" },
  { value: 15, label: "15ث" },
  { value: 30, label: "30ث" },
  { value: 60, label: "60ث" },
];

export function RoundTimer({
  roomCode,
  timer,
  isHost,
  active,
}: RoundTimerProps) {
  const durationSec: TimerDuration = timer?.durationSec ?? 0;
  const startedAtMs = timer?.startedAtMs ?? null;

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (durationSec <= 0 || !startedAtMs || !active) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => window.clearInterval(interval);
  }, [durationSec, startedAtMs, active]);

  async function handleSelectDuration(next: TimerDuration) {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await setRoundTimerDuration(roomCode, next);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestart() {
    if (!isHost || busy || durationSec <= 0) return;
    setBusy(true);
    try {
      await restartRoundTimer(roomCode);
    } finally {
      setBusy(false);
    }
  }

  // If Guest and timer is turned off, keep interface clean
  if (!isHost && durationSec === 0) {
    return null;
  }

  const totalMs = durationSec * 1000;
  const elapsedMs =
    startedAtMs && active ? Math.max(0, nowMs - startedAtMs) : 0;
  const remainingMs =
    durationSec > 0 && startedAtMs && active
      ? Math.max(0, totalMs - elapsedMs)
      : totalMs;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct =
    totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;

  const isRunning = durationSec > 0 && Boolean(startedAtMs) && active;
  const isWarning = isRunning && remainingSec <= 5 && remainingSec > 0;
  const isExpired = isRunning && remainingSec === 0;

  const formattedTime = `00:${String(remainingSec).padStart(2, "0")}`;

  return (
    <div
      className={`rounded-2xl border p-3 transition-all ${
        isExpired
          ? "border-[#EF4444] bg-[#EF4444]/15"
          : isWarning
          ? "border-[#F59E0B] bg-[#F59E0B]/15 animate-pulse"
          : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)]"
      }`}
    >
      {/* Top Row: Label + Host Duration Selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--th-text)]">
          {isWarning || isExpired ? (
            <AlertTriangle
              className={`h-4 w-4 ${
                isExpired ? "text-[#EF4444]" : "text-[#F59E0B]"
              }`}
            />
          ) : (
            <Timer className="h-4 w-4 text-[var(--th-accent-text)]" />
          )}
          <span>مؤقت الجولة</span>
        </div>

        {isHost ? (
          <div className="flex items-center gap-1">
            {TIMER_OPTIONS.map((opt) => {
              const selected = durationSec === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelectDuration(opt.value)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-black transition active:scale-95 ${
                    selected
                      ? "bg-[var(--th-accent)] text-[var(--th-accent-on)]"
                      : "border border-[var(--th-border-subtle)] bg-[var(--th-surface)] text-[var(--th-text-secondary)] hover:text-[var(--th-text)]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
            {durationSec > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRestart}
                title="إعادة تشغيل المؤقت"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--th-border-subtle)] bg-[var(--th-surface)] text-[var(--th-text-secondary)] transition hover:text-[var(--th-text)] active:scale-95"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ) : (
          <span className="rounded-lg border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2 py-0.5 text-[11px] font-black text-[var(--th-accent-text)]">
            {durationSec} ثانية
          </span>
        )}
      </div>

      {/* Countdown Readout & Progress Bar */}
      {durationSec > 0 && (
        <div className="mt-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-black">
            <span
              className={
                isExpired
                  ? "text-[#EF4444]"
                  : isWarning
                  ? "text-[#F59E0B]"
                  : "text-[var(--th-text-secondary)]"
              }
            >
              {isExpired
                ? "انتهى الوقت! ⏰"
                : isWarning
                ? "أوشك الوقت على الانتهاء!"
                : isRunning
                ? "الوقت المتبقي"
                : "جاهز للبدء مع الحركة التالية"}
            </span>
            <span
              dir="ltr"
              className={`cyber-num text-base font-black ${
                isExpired
                  ? "text-[#EF4444]"
                  : isWarning
                  ? "text-[#F59E0B]"
                  : "text-[var(--th-accent-text)]"
              }`}
            >
              {formattedTime}
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--th-surface-muted)]">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${isRunning ? progressPct : 100}%`,
                backgroundColor: isExpired
                  ? "#EF4444"
                  : isWarning
                  ? "#F59E0B"
                  : "var(--th-accent)",
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
