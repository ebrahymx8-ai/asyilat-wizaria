"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MessageCircleQuestion,
  RotateCcw,
  ShieldAlert,
  Shuffle,
  Sparkles,
  Timer,
  Trophy,
  UserCheck,
  Vote,
} from "lucide-react";
import {
  restartBaraSalfaTimer,
  revealBaraSalfaResult,
  setBaraSalfaPhase,
  setBaraSalfaTimerDuration,
  startBaraSalfaRound,
  submitBaraSalfaVote,
  subscribeToBaraSalfaRound,
  subscribeToMyBaraSalfaAssignment,
} from "@/lib/gameService";
import type {
  BaraSalfaAssignmentDoc,
  BaraSalfaPhase,
  BaraSalfaRoundDoc,
  PlayerDoc,
  PlayerKey,
  RoomDoc,
  TimerDuration,
} from "@/lib/types";

interface BaraSalfaGameProps {
  roomCode: string;
  room: RoomDoc;
  playersList: PlayerDoc[];
  myKey: PlayerKey;
  onOpenSummary?: () => void;
}

const TIMER_CHOICES: Array<{ value: TimerDuration; label: string }> = [
  { value: 0, label: "إيقاف" },
  { value: 15, label: "15ث" },
  { value: 30, label: "30ث" },
  { value: 60, label: "60ث" },
];

const PHASE_STEPS: Array<{ id: BaraSalfaPhase; label: string }> = [
  { id: "reveal", label: "السرية" },
  { id: "discussion", label: "النقاش" },
  { id: "voting", label: "التصويت" },
  { id: "result", label: "النتيجة" },
];

export function BaraSalfaGame({
  roomCode,
  playersList,
  myKey,
  onOpenSummary,
}: BaraSalfaGameProps) {
  const isHost = myKey === "p1";

  const [round, setRound] = useState<BaraSalfaRoundDoc | null>(null);
  const [assignment, setAssignment] = useState<BaraSalfaAssignmentDoc | null>(
    null
  );
  const [cardVisible, setCardVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const lastRoundKeyRef = useRef<string>("");

  // Subscribe to public round state
  useEffect(() => {
    if (!roomCode) return;
    const unsub = subscribeToBaraSalfaRound(roomCode, (data) => {
      setRound(data);
    });
    return () => unsub();
  }, [roomCode]);

  // Subscribe ONLY to this player's isolated secret assignment doc
  useEffect(() => {
    if (!roomCode || !myKey) return;
    const unsub = subscribeToMyBaraSalfaAssignment(roomCode, myKey, (data) => {
      setAssignment(data);
    });
    return () => unsub();
  }, [roomCode, myKey]);

  // Auto-hide secret card whenever a new round or new word is dealt for screen privacy
  const assignmentStamp =
    assignment?.updatedAt && typeof assignment.updatedAt.toMillis === "function"
      ? String(assignment.updatedAt.toMillis())
      : "";
  const roundPrivacyKey = `${round?.roundNumber ?? 0}_${assignment?.word ?? "none"}_${assignment?.isOutOfLoop ? "out" : "in"}_${assignmentStamp}`;

  useEffect(() => {
    if (lastRoundKeyRef.current !== roundPrivacyKey) {
      lastRoundKeyRef.current = roundPrivacyKey;
      setCardVisible(false);
    }
  }, [roundPrivacyKey]);

  // Discussion countdown ticker
  const timerRunning =
    round?.phase === "discussion" &&
    (round?.timerSec ?? 0) > 0 &&
    Boolean(round?.timerStartedAtMs);

  useEffect(() => {
    if (!timerRunning) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const remainingSec = useMemo(() => {
    if (!round || round.timerSec <= 0) return null;
    if (!round.timerStartedAtMs) return round.timerSec;
    const elapsed = Math.floor((nowMs - round.timerStartedAtMs) / 1000);
    return Math.max(0, round.timerSec - elapsed);
  }, [round, nowMs]);

  const isUrgent =
    remainingSec !== null &&
    remainingSec > 0 &&
    remainingSec <= 5 &&
    timerRunning;
  const isExpired =
    remainingSec !== null && remainingSec === 0 && timerRunning;

  const normalizedPlayers = useMemo(() => {
    return playersList.map((p, idx) => ({
      id: p.id ?? `p${idx + 1}`,
      name: p.name || `لاعب ${idx + 1}`,
      role: p.role,
    }));
  }, [playersList]);

  const playerNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    normalizedPlayers.forEach((p) => {
      map[p.id] = p.name;
    });
    return map;
  }, [normalizedPlayers]);

  const hasValidAssignment = Boolean(
    round && assignment && assignment.roundNumber === round.roundNumber
  );

  const votesMap = round?.votes ?? {};
  const myVote = votesMap[myKey] ?? null;
  const votedCount = Object.keys(votesMap).length;
  const totalPlayers = Math.max(2, normalizedPlayers.length);

  // Suspect list: in 3+ player rooms exclude self; in 2-player rooms allow voting for either
  const suspectChoices = useMemo(() => {
    if (normalizedPlayers.length > 2) {
      return normalizedPlayers.filter((p) => p.id !== myKey);
    }
    return normalizedPlayers;
  }, [normalizedPlayers, myKey]);

  async function handleStartOrNextRound(keepRoundNumber = false) {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await startBaraSalfaRound(roomCode, { keepRoundNumber });
    } finally {
      setBusy(false);
    }
  }

  async function handleSetPhase(nextPhase: "reveal" | "discussion" | "voting") {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await setBaraSalfaPhase(roomCode, nextPhase);
    } finally {
      setBusy(false);
    }
  }

  async function handleTimerSelect(sec: TimerDuration) {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await setBaraSalfaTimerDuration(roomCode, sec);
    } finally {
      setBusy(false);
    }
  }

  async function handleRestartTimer() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await restartBaraSalfaTimer(roomCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleVote(suspectId: string) {
    if (!round || round.phase !== "voting" || busy) return;
    setBusy(true);
    try {
      await submitBaraSalfaVote(roomCode, myKey, suspectId, totalPlayers);
    } finally {
      setBusy(false);
    }
  }

  async function handleRevealResultNow() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await revealBaraSalfaResult(roomCode);
    } finally {
      setBusy(false);
    }
  }

  if (!round) {
    return (
      <section className="cyber-card rounded-3xl p-6 text-center space-y-3 animate-fade-in-up">
        <Loader2 className="mx-auto h-8 w-8 animate-spin text-[var(--th-p2)]" />
        <p className="text-sm font-black text-[var(--th-text)]">
          جاري توزيع الأدوار السرية لجولة «برا السالفة»...
        </p>
        {isHost && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartOrNextRound(false)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--th-p1)] px-5 py-3 text-xs font-black text-[var(--th-p1-on)] glow-pink transition active:scale-95"
          >
            <Shuffle className="h-4 w-4" />
            <span>بدء الجولة الآن</span>
          </button>
        )}
      </section>
    );
  }

  const phaseIndex = PHASE_STEPS.findIndex((s) => s.id === round.phase);
  const outOfLoopName = round.revealedOutOfLoopId
    ? playerNameMap[round.revealedOutOfLoopId] || "لاعب"
    : "—";
  const accusedName = round.accusedPlayerId
    ? playerNameMap[round.accusedPlayerId] || "لاعب"
    : null;

  return (
    <section className="space-y-3.5 animate-fade-in-up">
      {/* Header Banner + Phase Stepper */}
      <div className="cyber-card rounded-3xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-lg">
              🕵️
            </span>
            <div>
              <h2 className="text-base font-black text-[var(--th-text)]">
                برا السالفة
              </h2>
              <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                الجولة #{round.roundNumber} • الموضوع:{" "}
                <span className="font-black text-[var(--th-accent-text)]">
                  {round.category}
                </span>
              </p>
            </div>
          </div>

          {isHost && round.phase !== "result" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStartOrNextRound(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-1.5 text-[11px] font-black text-[var(--th-p2-text)] transition active:scale-95 disabled:opacity-55"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>تبديل الكلمة</span>
            </button>
          )}
        </div>

        {/* Recycle Notice (No Remaining Counter!) */}
        {round.cycleNotice && (
          <div className="rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3 py-1.5 text-center text-[11px] font-black text-[var(--th-accent-text)]">
            {round.cycleNotice}
          </div>
        )}

        {/* 4-Step Phase Progress Pills */}
        <div className="grid grid-cols-4 gap-1.5">
          {PHASE_STEPS.map((step, idx) => {
            const isActive = idx === phaseIndex;
            const isDone = idx < phaseIndex;
            return (
              <div
                key={step.id}
                className={`rounded-xl border px-2 py-1.5 text-center text-[11px] font-black transition ${
                  isActive
                    ? "border-[var(--th-p1)] bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
                    : isDone
                    ? "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-text)]"
                    : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-muted)]"
                }`}
              >
                {step.label}
              </div>
            );
          })}
        </div>
      </div>

      {/* Per-Player Private Secret Card (Visible during reveal, discussion, voting) */}
      {round.phase !== "result" && (
        <div
          className={`rounded-3xl border-2 p-4 space-y-3 transition ${
            cardVisible && hasValidAssignment && assignment?.isOutOfLoop
              ? "cyber-card-pink border-[var(--th-p1)] glow-pink"
              : cardVisible && hasValidAssignment
              ? "cyber-card-yellow border-[var(--th-accent)] glow-yellow"
              : "cyber-card border-[var(--th-p2-border)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--th-text)]">
              <Sparkles className="h-4 w-4 text-[var(--th-p1)]" />
              <span>بطاقتك السرية (على جهازك فقط)</span>
            </span>

            <button
              type="button"
              onClick={() => setCardVisible((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black transition active:scale-95 ${
                cardVisible
                  ? "border border-[var(--th-border)] bg-[var(--th-surface-alt)] text-[var(--th-text)]"
                  : "bg-[var(--th-p2)] text-[var(--th-p2-on)] glow-cyan"
              }`}
            >
              {cardVisible ? (
                <>
                  <EyeOff className="h-4 w-4" />
                  <span>إخفاء بطاقتي</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4" />
                  <span>إظهار بطاقتي</span>
                </>
              )}
            </button>
          </div>

          {!hasValidAssignment ? (
            <div className="rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] p-4 text-center space-y-1.5">
              <p className="text-xs font-black text-[var(--th-text)]">
                انضممت أثناء جولة قائمة حالياً
              </p>
              <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                ستحصل على بطاقتك السرية تلقائياً في الجولة القادمة — أو يمكن
                للمضيف الضغط على «تبديل الكلمة» لإدخالك فوراً!
              </p>
            </div>
          ) : !cardVisible ? (
            <button
              type="button"
              onClick={() => setCardVisible(true)}
              className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] px-4 py-6 text-center transition hover:border-[var(--th-p2)] active:scale-[0.99]"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--th-p2-soft)] text-[var(--th-p2-text)]">
                <Eye className="h-6 w-6" />
              </div>
              <p className="text-sm font-black text-[var(--th-text)]">
                اضغط لإظهار دورك وكلمتك السرية
              </p>
              <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                تأكد أن لا أحد ينظر إلى شاشتك قبل الفتح 🔒
              </p>
            </button>
          ) : assignment?.isOutOfLoop ? (
            /* Impostor / Out of the Loop Secret View */
            <div className="rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] p-5 text-center space-y-2.5 animate-fade-in-up">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--th-p1)] px-3 py-1 text-xs font-black text-[var(--th-p1-on)]">
                أنت «برا السالفة» 🕵️
              </span>
              <p className="text-xs font-black text-[var(--th-text)]">
                الموضوع العام:{" "}
                <span className="text-[var(--th-accent-text)]">
                  {assignment.category}
                </span>
              </p>
              <div className="rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-surface)] p-3 text-xs font-bold leading-relaxed text-[var(--th-p1-banner-text)]">
                ⚠️ تنبيه مهم: لا تملك الكلمة السرية! استمع لأسئلة وإجابات الباقين،
                وحاول الترقيع والتمويه وتخمين الموضوع بدون ما تنكشف!
              </div>
            </div>
          ) : (
            /* In-the-Loop Secret Word View */
            <div className="rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] p-5 text-center space-y-2.5 animate-fade-in-up">
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-3 py-1 text-[11px] font-black text-[var(--th-p2-text)]">
                <UserCheck className="h-3.5 w-3.5" />
                <span>أنت داخل السالفة ✓</span>
              </span>
              <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                الموضوع: {assignment?.category}
              </p>
              <div className="rounded-2xl border-2 border-[var(--th-accent)] bg-[var(--th-surface)] px-4 py-4 shadow-sm">
                <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                  الكلمة السرية هي:
                </p>
                <p className="mt-1 text-2xl font-black text-[var(--th-accent-text)] text-glow-yellow">
                  {assignment?.word}
                </p>
              </div>
              <p className="text-[11px] font-bold leading-relaxed text-[var(--th-text-secondary)]">
                اسأل وأجب بذكاء حول الكلمة بدون ما تكشفها مباشرة لـ «برا السالفة»!
              </p>
            </div>
          )}
        </div>
      )}

      {/* PHASE 1: REVEAL */}
      {round.phase === "reveal" && (
        <div className="cyber-card rounded-3xl p-4 space-y-3">
          <div className="text-center space-y-1">
            <h3 className="text-sm font-black text-[var(--th-text)]">
              المرحلة 1: كل لاعب يشوف بطاقته سراً 👀
            </h3>
            <p className="text-xs font-bold leading-relaxed text-[var(--th-text-secondary)]">
              بعد ما يطّلع الجميع على بطاقتهم ويخفونها، ابدؤوا مرحلة النقاش
              والأسئلة!
            </p>
          </div>

          {isHost && (
            <>
              {/* Discussion Timer Presets */}
              <div className="rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-black text-[var(--th-text-secondary)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Timer className="h-3.5 w-3.5 text-[var(--th-p2-text)]" />
                    <span>مؤقت النقاش الاختياري</span>
                  </span>
                  <span className="text-[var(--th-accent-text)]">
                    {round.timerSec > 0 ? `${round.timerSec} ثانية` : "متوقف"}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {TIMER_CHOICES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTimerSelect(opt.value)}
                      className={`rounded-xl border py-2 text-xs font-black transition active:scale-95 ${
                        round.timerSec === opt.value
                          ? "border-[var(--th-p2)] bg-[var(--th-p2)] text-[var(--th-p2-on)]"
                          : "border-[var(--th-border-subtle)] bg-[var(--th-surface)] text-[var(--th-text-secondary)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSetPhase("discussion")}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p1)] px-5 py-3.5 text-sm font-black text-[var(--th-p1-on)] glow-pink transition active:scale-[0.98] disabled:opacity-60"
              >
                <MessageCircleQuestion className="h-5 w-5" />
                <span>الكل جاهز — ابدأ النقاش والأسئلة</span>
              </button>
            </>
          )}

          {!isHost && (
            <p className="rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2.5 text-center text-xs font-bold text-[var(--th-text-muted)]">
              بانتظار المضيف لبدء مرحلة النقاش...
            </p>
          )}
        </div>
      )}

      {/* PHASE 2: DISCUSSION */}
      {round.phase === "discussion" && (
        <div className="cyber-card rounded-3xl p-4 space-y-3.5">
          <div className="text-center space-y-1">
            <h3 className="text-sm font-black text-[var(--th-text)]">
              المرحلة 2: النقاش والأسئلة 💬
            </h3>
            <p className="text-xs font-bold leading-relaxed text-[var(--th-text-secondary)]">
              اسألوا بعض أسئلة ذكية وغير مباشرة عن الموضوع لكشف مين «برا
              السالفة»!
            </p>
          </div>

          {/* Synced Optional Countdown Timer */}
          {round.timerSec > 0 && remainingSec !== null && (
            <div
              className={`rounded-2xl border-2 px-4 py-3 text-center transition ${
                isExpired || isUrgent
                  ? "border-rose-500 bg-rose-500/15 animate-pulse"
                  : "border-[var(--th-accent-border)] bg-[var(--th-accent-soft)]"
              }`}
            >
              <div className="flex items-center justify-center gap-2">
                <Timer
                  className={`h-5 w-5 ${
                    isExpired || isUrgent
                      ? "text-rose-500"
                      : "text-[var(--th-accent-text)]"
                  }`}
                />
                <span
                  dir="ltr"
                  className={`cyber-num text-3xl font-black ${
                    isExpired || isUrgent
                      ? "text-rose-500"
                      : "text-[var(--th-accent-text)]"
                  }`}
                >
                  {String(Math.floor(remainingSec / 60)).padStart(2, "0")}:
                  {String(remainingSec % 60).padStart(2, "0")}
                </span>
              </div>
              {isExpired && (
                <p className="mt-1 text-xs font-black text-rose-500">
                  ⏰ انتهى وقت النقاش! حان وقت التصويت
                </p>
              )}
            </div>
          )}

          {isHost && (
            <div className="space-y-2.5">
              {/* Host Quick Timer Adjust / Restart */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] p-2">
                <div className="flex items-center gap-1">
                  {TIMER_CHOICES.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleTimerSelect(opt.value)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-black transition ${
                        round.timerSec === opt.value
                          ? "bg-[var(--th-p2)] text-[var(--th-p2-on)]"
                          : "bg-[var(--th-surface)] text-[var(--th-text-muted)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {round.timerSec > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRestartTimer()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2.5 py-1 text-[11px] font-black text-[var(--th-accent-text)] active:scale-95"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>إعادة الوقت</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSetPhase("voting")}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p1)] px-5 py-3.5 text-sm font-black text-[var(--th-p1-on)] glow-pink transition active:scale-[0.98] disabled:opacity-60"
              >
                <Vote className="h-5 w-5" />
                <span>انتقل لمرحلة التصويت 🗳️</span>
              </button>
            </div>
          )}

          {!isHost && (
            <p className="rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2.5 text-center text-xs font-bold text-[var(--th-text-muted)]">
              المضيف سيفتح التصويت فور انتهاء النقاش...
            </p>
          )}
        </div>
      )}

      {/* PHASE 3: VOTING */}
      {round.phase === "voting" && (
        <div className="cyber-card rounded-3xl p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-black text-[var(--th-text)]">
                المرحلة 3: صوّت ضد «برا السالفة» 🗳️
              </h3>
              <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                اختر اللاعب الذي تشك أنه لا يعرف الكلمة السرية
              </p>
            </div>
            <span className="cyber-num shrink-0 rounded-full border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2.5 py-1 text-xs font-black text-[var(--th-accent-text)]">
              {votedCount}/{totalPlayers}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {suspectChoices.map((player) => {
              const selected = myVote === player.id;
              return (
                <button
                  key={player.id}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleVote(player.id)}
                  className={`flex items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-3.5 text-right transition active:scale-95 disabled:opacity-65 ${
                    selected
                      ? "border-[var(--th-p1)] bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
                      : "border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] text-[var(--th-text)] hover:border-[var(--th-p2)]"
                  }`}
                >
                  <span className="truncate text-sm font-black">
                    {player.name}
                    {player.id === myKey ? " (أنت)" : ""}
                  </span>
                  {selected && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                </button>
              );
            })}
          </div>

          {myVote && (
            <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-center text-xs font-black text-emerald-500">
              تم تسجيل صوتك ضد «{playerNameMap[myVote] || "لاعب"}» ✓ بانتظار
              البقية...
            </p>
          )}

          {isHost && (
            <button
              type="button"
              disabled={busy || votedCount === 0}
              onClick={() => void handleRevealResultNow()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-xs font-black text-[var(--th-accent-text)] transition active:scale-95 disabled:opacity-50"
            >
              <Trophy className="h-4 w-4" />
              <span>كشف النتيجة الآن</span>
            </button>
          )}
        </div>
      )}

      {/* PHASE 4: RESULT REVEAL */}
      {round.phase === "result" && (
        <div className="space-y-3.5 animate-fade-in-up">
          <div
            className={`rounded-3xl border-2 p-5 text-center space-y-3 ${
              round.caught
                ? "cyber-card-yellow border-[var(--th-accent)] glow-yellow"
                : "cyber-card-pink border-[var(--th-p1)] glow-pink"
            }`}
          >
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--th-surface)] shadow-md">
              {round.caught ? (
                <Trophy className="h-8 w-8 text-[var(--th-accent-text)]" />
              ) : (
                <AlertTriangle className="h-8 w-8 text-[var(--th-p1)]" />
              )}
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-[var(--th-text)]">
                {round.caught
                  ? "تم كشف «برا السالفة»! 🎉"
                  : "أفلت «برا السالفة» بنجاح! 🕵️"}
              </h3>
              <p className="text-xs font-bold text-[var(--th-text-secondary)]">
                {round.caught
                  ? `أحسنتُم! +1 نقطة لكل من صوّت ضد ${outOfLoopName}`
                  : accusedName
                  ? `الأغلبية شكّت في ${accusedName} — +2 نقطة لـ ${outOfLoopName}!`
                  : `تساوت الأصوات ولم ينكشف — +2 نقطة لـ ${outOfLoopName}!`}
              </p>
            </div>

            {/* Revealed Impostor & Secret Word Cards */}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div className="rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-surface)] p-3">
                <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                  اللي كان برا السالفة
                </p>
                <p className="mt-1 truncate text-base font-black text-[var(--th-p1-text)]">
                  🕵️ {outOfLoopName}
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-surface)] p-3">
                <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                  الكلمة الحقيقية
                </p>
                <p className="mt-1 truncate text-base font-black text-[var(--th-accent-text)]">
                  {round.revealedWord || "—"}
                </p>
              </div>
            </div>
          </div>

          {/* Votes Breakdown */}
          <div className="cyber-card rounded-3xl p-4 space-y-2.5">
            <h4 className="text-xs font-black text-[var(--th-text-secondary)]">
              ملخص التصويت:
            </h4>
            {Object.keys(votesMap).length === 0 ? (
              <p className="text-xs font-bold text-[var(--th-text-muted)]">
                لم يتم تسجيل أصوات في هذه الجولة.
              </p>
            ) : (
              <div className="space-y-1.5">
                {Object.entries(votesMap).map(([voterId, suspectId]) => {
                  const isCorrect = suspectId === round.revealedOutOfLoopId;
                  return (
                    <div
                      key={voterId}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                        isCorrect
                          ? "border-emerald-500/40 bg-emerald-500/10 text-[var(--th-text)]"
                          : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-secondary)]"
                      }`}
                    >
                      <span>
                        <strong className="font-black">
                          {playerNameMap[voterId] || "لاعب"}
                        </strong>{" "}
                        صوّت ضد{" "}
                        <strong className="font-black text-[var(--th-p1-text)]">
                          {playerNameMap[suspectId] || "لاعب"}
                        </strong>
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${
                          isCorrect
                            ? "bg-emerald-500 text-white"
                            : "bg-[var(--th-surface-muted)] text-[var(--th-text-muted)]"
                        }`}
                      >
                        {isCorrect ? "صحيح ✓" : "خطأ"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Host Next Round + Summary Actions */}
          <div className="space-y-2">
            {isHost ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartOrNextRound(false)}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p1)] px-5 py-4 text-sm font-black text-[var(--th-p1-on)] glow-pink transition active:scale-[0.98] disabled:opacity-60"
              >
                <Shuffle className="h-5 w-5" />
                <span>جولة جديدة بكلمة عشوائية</span>
              </button>
            ) : (
              <p className="cyber-card rounded-2xl px-4 py-3 text-center text-xs font-bold text-[var(--th-text-muted)]">
                بانتظار المضيف لبدء جولة جديدة...
              </p>
            )}

            {onOpenSummary && (
              <button
                type="button"
                onClick={onOpenSummary}
                className="cyber-card-yellow flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-black text-[var(--th-accent-text)] transition active:scale-95"
              >
                <Award className="h-4 w-4" />
                <span>عرض ملخص الجلسة</span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
