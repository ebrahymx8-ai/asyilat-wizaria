"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Send,
  Shuffle,
  Sparkles,
  Timer,
  Trophy,
  Users,
} from "lucide-react";
import {
  CATEGORY_FIELDS,
  commitCategoriesScores,
  computeCategoriesAutoScores,
  finishCategoriesRoundForReview,
  setCategoriesFieldScore,
  setCategoriesTimerDuration,
  startNextCategoriesRound,
  submitCategoriesAnswers,
} from "@/lib/gameService";
import type {
  CategoriesGameState,
  CategoriesTimerDuration,
  CategoryFieldKey,
  PlayerDoc,
  PlayerKey,
  RoomDoc,
} from "@/lib/types";

interface CategoriesGameProps {
  roomCode: string;
  room: RoomDoc;
  playersList: PlayerDoc[];
  myKey: PlayerKey;
  myName: string;
  onOpenSummary?: () => void;
}

const FIELD_META: Array<{
  key: CategoryFieldKey;
  label: string;
  emoji: string;
  placeholder: string;
}> = [
  { key: "human", label: "إنسان", emoji: "👤", placeholder: "اسم ولد أو بنت..." },
  { key: "animal", label: "حيوان", emoji: "🦁", placeholder: "اسم حيوان أو طائر..." },
  { key: "object", label: "جماد", emoji: "🪑", placeholder: "شيء غير حي..." },
  { key: "plant", label: "نبات", emoji: "🌿", placeholder: "فاكهة، زهرة، أو شجرة..." },
  { key: "country", label: "بلاد", emoji: "🌍", placeholder: "دولة أو مدينة..." },
];

const TIMER_CHOICES: Array<{ value: CategoriesTimerDuration; label: string }> = [
  { value: 0, label: "إيقاف" },
  { value: 30, label: "30ث" },
  { value: 60, label: "60ث" },
  { value: 90, label: "90ث" },
];

const EMPTY_ANSWERS: Record<CategoryFieldKey, string> = {
  human: "",
  animal: "",
  object: "",
  plant: "",
  country: "",
};

export function CategoriesGame({
  roomCode,
  room,
  playersList,
  myKey,
  myName,
  onOpenSummary,
}: CategoriesGameProps) {
  const state = room.gameState as CategoriesGameState;
  const letter = state?.letter ?? "أ";
  const roundNumber = state?.roundNumber ?? 1;
  const status = state?.status ?? "playing";
  const durationSec: CategoriesTimerDuration = state?.durationSec ?? 60;
  const startedAt = state?.startedAt ?? Date.now();
  const submissions = state?.submissions ?? {};
  const pointsCommitted = Boolean(state?.pointsCommitted);
  const cycleNotice = state?.cycleNotice ?? null;

  const isHost = myKey === "p1";
  const mySubmission = submissions[myKey] ?? null;
  const totalPlayers = Math.max(2, playersList.length);
  const submittedCount = Object.keys(submissions).length;

  const [draft, setDraft] = useState<Record<CategoryFieldKey, string>>({
    ...EMPTY_ANSWERS,
  });
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const autoSubmittedRef = useRef<string>("");

  const roundSignature = `${roundNumber}_${letter}_${startedAt}`;

  // Clear local inputs whenever a new round or new letter starts
  useEffect(() => {
    setDraft({ ...EMPTY_ANSWERS });
    autoSubmittedRef.current = "";
  }, [roundNumber, letter]);

  // Live countdown ticker while playing
  useEffect(() => {
    if (status !== "playing" || durationSec <= 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [status, durationSec, startedAt]);

  const totalMs = durationSec * 1000;
  const remainingMs =
    durationSec > 0
      ? Math.max(0, totalMs - Math.max(0, nowMs - startedAt))
      : 0;
  const remainingSec = Math.ceil(remainingMs / 1000);
  const progressPct =
    totalMs > 0 ? Math.max(0, Math.min(100, (remainingMs / totalMs) * 100)) : 0;
  const isWarning = status === "playing" && durationSec > 0 && remainingSec <= 10 && remainingSec > 0;
  const isExpired = status === "playing" && durationSec > 0 && remainingSec === 0;

  // Auto-submit whatever player typed when timer hits 0, and Host moves round to review
  useEffect(() => {
    if (!isExpired || status !== "playing") return;
    if (autoSubmittedRef.current === roundSignature) return;
    autoSubmittedRef.current = roundSignature;

    const runAutoFinish = async () => {
      try {
        if (!mySubmission) {
          await submitCategoriesAnswers(
            roomCode,
            myKey,
            myName,
            draft,
            totalPlayers
          );
        }
        if (isHost) {
          window.setTimeout(() => {
            void finishCategoriesRoundForReview(roomCode);
          }, 900);
        }
      } catch {
        // Ignore transient race
      }
    };

    void runAutoFinish();
  }, [
    isExpired,
    status,
    roundSignature,
    mySubmission,
    roomCode,
    myKey,
    myName,
    draft,
    totalPlayers,
    isHost,
  ]);

  const scoredFields = useMemo(() => {
    if (state?.scoredFields) return state.scoredFields;
    return computeCategoriesAutoScores(letter, submissions);
  }, [state?.scoredFields, letter, submissions]);

  const reviewPlayers = useMemo(() => {
    const ids = new Set<string>([
      ...playersList.map((p) => p.id ?? "").filter(Boolean),
      ...Object.keys(submissions),
    ]);
    return Array.from(ids).map((pid) => {
      const docPlayer = playersList.find((p) => p.id === pid);
      const sub = submissions[pid];
      const fieldScores = scoredFields[pid] ?? {
        human: 0,
        animal: 0,
        object: 0,
        plant: 0,
        country: 0,
      };
      const roundTotal = CATEGORY_FIELDS.reduce(
        (sum, f) => sum + (fieldScores[f] ?? 0),
        0
      );
      return {
        id: pid,
        name: sub?.playerName || docPlayer?.name || pid,
        submission: sub ?? null,
        fieldScores,
        roundTotal,
      };
    });
  }, [playersList, submissions, scoredFields]);

  const rankedRoundPlayers = useMemo(
    () => [...reviewPlayers].sort((a, b) => b.roundTotal - a.roundTotal),
    [reviewPlayers]
  );

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    if (mySubmission || busy || status !== "playing") return;
    setBusy(true);
    try {
      await submitCategoriesAnswers(
        roomCode,
        myKey,
        myName,
        draft,
        totalPlayers
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleHostFinishNow() {
    if (!isHost || busy || status !== "playing") return;
    setBusy(true);
    try {
      await finishCategoriesRoundForReview(roomCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleCycleScore(
    targetPlayerId: string,
    field: CategoryFieldKey,
    currentPoints: number
  ) {
    if (!isHost || pointsCommitted || busy) return;
    const nextPoints: 0 | 5 | 10 =
      currentPoints === 10 ? 5 : currentPoints === 5 ? 0 : 10;
    setBusy(true);
    try {
      await setCategoriesFieldScore(roomCode, targetPlayerId, field, nextPoints);
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitScores() {
    if (!isHost || pointsCommitted || busy) return;
    setBusy(true);
    try {
      await commitCategoriesScores(roomCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleNextRound() {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await startNextCategoriesRound(roomCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectTimer(nextSec: CategoriesTimerDuration) {
    if (!isHost || busy) return;
    setBusy(true);
    try {
      await setCategoriesTimerDuration(roomCode, nextSec);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cyber-card animate-fade-in-up rounded-3xl p-4 sm:p-5 space-y-4">
      {/* Header & Giant Arabic Letter */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="text-[11px] font-bold text-[var(--th-p2-text)]">
            الجولة #{roundNumber} • لعبة جماعية
          </span>
          <h2 className="text-base sm:text-lg font-black text-[var(--th-text)]">
            إنسان حيوان جماد نبات بلاد
          </h2>
        </div>

        {/* Giant Glowing Round Letter */}
        <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] glow-yellow">
          <span className="text-[9px] font-extrabold text-[var(--th-accent-text)] opacity-85">
            الحرف
          </span>
          <span className="text-3xl font-black leading-none text-[var(--th-accent-text)]">
            {letter}
          </span>
        </div>
      </div>

      {cycleNotice && (
        <div className="rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3 py-1.5 text-center text-[11px] font-extrabold text-[var(--th-accent-text)]">
          {cycleNotice}
        </div>
      )}

      {/* Optional Round Timer (Playing State) */}
      {status === "playing" && (
        <div
          className={`rounded-2xl border p-3 transition-all ${
            isExpired
              ? "border-[#EF4444] bg-[#EF4444]/15"
              : isWarning
              ? "border-[#F59E0B] bg-[#F59E0B]/15 animate-pulse"
              : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)]"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[var(--th-text)]">
              {isWarning || isExpired ? (
                <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
              ) : (
                <Timer className="h-4 w-4 text-[var(--th-accent-text)]" />
              )}
              <span>مؤقت الجولة</span>
            </span>

            {isHost ? (
              <div className="flex items-center gap-1">
                {TIMER_CHOICES.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSelectTimer(opt.value)}
                    className={`rounded-lg px-2 py-1 text-[11px] font-black transition active:scale-95 ${
                      durationSec === opt.value
                        ? "bg-[var(--th-accent)] text-[var(--th-accent-on)]"
                        : "border border-[var(--th-border-subtle)] bg-[var(--th-surface)] text-[var(--th-text-secondary)]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : durationSec > 0 ? (
              <span className="text-xs font-black text-[var(--th-accent-text)]">
                {durationSec} ثانية
              </span>
            ) : (
              <span className="text-xs font-bold text-[var(--th-text-muted)]">
                بدون مؤقت
              </span>
            )}
          </div>

          {durationSec > 0 && (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-black">
                <span className="text-[var(--th-text-secondary)]">
                  {isExpired
                    ? "انتهى الوقت! جاري جمع الإجابات..."
                    : isWarning
                    ? "أسرع! باقي ثوانٍ قليلة ⏱️"
                    : "الوقت المتبقي"}
                </span>
                <span
                  dir="ltr"
                  className="cyber-num text-base font-black text-[var(--th-accent-text)]"
                >
                  {Math.floor(remainingSec / 60)}:
                  {String(remainingSec % 60).padStart(2, "0")}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--th-surface-muted)]">
                <div
                  className="h-full rounded-full transition-all duration-200"
                  style={{
                    width: `${progressPct}%`,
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
      )}

      {/* ==================== PLAYING PHASE ==================== */}
      {status === "playing" ? (
        <div className="space-y-4">
          {/* Live Submission Progress */}
          <div className="flex items-center justify-between rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 py-2 text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-[var(--th-text-secondary)]">
              <Users className="h-4 w-4 text-[var(--th-p2-text)]" />
              <span>أكملوا التعبئة</span>
            </span>
            <span className="cyber-num font-black text-[var(--th-p1-text)]">
              {submittedCount} / {totalPlayers}
            </span>
          </div>

          {!mySubmission ? (
            <form onSubmit={handleSubmitForm} className="space-y-3">
              {FIELD_META.map((field) => (
                <div key={field.key} className="space-y-1">
                  <label
                    htmlFor={`cat-${field.key}`}
                    className="flex items-center gap-1.5 text-xs font-black text-[var(--th-text)]"
                  >
                    <span aria-hidden="true">{field.emoji}</span>
                    <span>{field.label}</span>
                    <span className="text-[10px] font-bold text-[var(--th-text-muted)]">
                      (بحرف {letter})
                    </span>
                  </label>
                  <input
                    id={`cat-${field.key}`}
                    type="text"
                    maxLength={32}
                    value={draft[field.key]}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    placeholder={field.placeholder}
                    autoComplete="off"
                    className="w-full rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-alt)] px-3.5 py-2.5 text-sm font-bold text-[var(--th-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-p1)] focus:outline-none focus:ring-2 focus:ring-[var(--th-p1)]/25"
                  />
                </div>
              ))}

              <button
                type="submit"
                disabled={busy}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p1)] px-5 py-3.5 text-sm font-black text-[var(--th-p1-on)] transition active:scale-[0.98] disabled:opacity-60 glow-pink"
              >
                <Send className="h-4 w-4" />
                <span>خلصت / إرسال الإجابات</span>
              </button>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] p-4 text-center space-y-2">
                <div className="inline-flex items-center gap-1.5 text-sm font-black text-[var(--th-p2-text)]">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>تم إرسال إجاباتك بنجاح!</span>
                </div>
                <p className="text-xs font-bold text-[var(--th-text-secondary)]">
                  بانتظار بقية اللاعبين ({submittedCount} / {totalPlayers})...
                </p>

                <div className="mt-2 grid grid-cols-2 gap-1.5 pt-1 text-right text-xs">
                  {FIELD_META.map((f) => (
                    <div
                      key={f.key}
                      className="rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface)] px-2.5 py-1.5"
                    >
                      <span className="text-[10px] font-bold text-[var(--th-text-muted)]">
                        {f.emoji} {f.label}:
                      </span>{" "}
                      <strong className="font-black text-[var(--th-text)]">
                        {mySubmission.answers[f.key] || "—"}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Host early review button */}
          {isHost && submittedCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleHostFinishNow()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-xs font-black text-[var(--th-accent-text)] transition active:scale-[0.98]"
            >
              <Sparkles className="h-4 w-4" />
              <span>إنهاء الجولة والانتقال للمراجعة الآن</span>
            </button>
          )}
        </div>
      ) : (
        /* ==================== REVIEW & SCORING PHASE ==================== */
        <div className="space-y-4 animate-fade-in-up">
          {/* Round Standings Summary */}
          <div className="rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--th-accent-text)]">
                <Trophy className="h-4 w-4" />
                <span>نقاط الجولة #{roundNumber} (حرف {letter})</span>
              </span>
              {pointsCommitted && (
                <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black text-white">
                  تم الاعتماد ✓
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {rankedRoundPlayers.map((p, idx) => (
                <div
                  key={p.id}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface)] px-2.5 py-1 text-xs font-black text-[var(--th-text)]"
                >
                  <span>{idx === 0 ? "🥇" : idx === 1 ? "🥈" : "⭐"}</span>
                  <span>{p.name}</span>
                  <span className="cyber-num text-[var(--th-p1)]">
                    +{p.roundTotal}
                  </span>
                </div>
              ))}
            </div>

            {isHost && !pointsCommitted && (
              <p className="text-[10px] font-bold text-[var(--th-text-secondary)]">
                تلميح للمضيف: اضغط على نقطة أي إجابة بالأسفل لتعديلها (10 فريد /
                5 مكرر / 0 غير مطابق) ثم اضغط «اعتماد النقاط».
              </p>
            )}
          </div>

          {/* Comparison Cards by Category */}
          <div className="space-y-2.5">
            {FIELD_META.map((field) => (
              <div
                key={field.key}
                className="rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] p-3 space-y-2"
              >
                <div className="flex items-center gap-1.5 text-xs font-black text-[var(--th-text)]">
                  <span>{field.emoji}</span>
                  <span>{field.label}</span>
                </div>

                <div className="space-y-1.5">
                  {reviewPlayers.map((p) => {
                    const ans = p.submission?.answers?.[field.key] ?? "";
                    const pts = p.fieldScores[field.key] ?? 0;

                    return (
                      <div
                        key={`${field.key}-${p.id}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface)] px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="text-[10px] font-extrabold text-[var(--th-text-muted)]">
                            {p.name}:
                          </span>{" "}
                          <span
                            className={`text-sm font-black ${
                              ans
                                ? "text-[var(--th-text)]"
                                : "text-[var(--th-text-muted)]"
                            }`}
                          >
                            {ans || "لم يكتب إجابة"}
                          </span>
                        </div>

                        {isHost && !pointsCommitted ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void handleCycleScore(p.id, field.key, pts)
                            }
                            title="اضغط لتعديل النقاط"
                            className={`cyber-num shrink-0 rounded-lg px-2.5 py-1 text-xs font-black transition active:scale-90 ${
                              pts === 10
                                ? "bg-emerald-600 text-white"
                                : pts === 5
                                ? "bg-amber-500 text-white"
                                : "bg-[var(--th-surface-muted)] text-[var(--th-text-muted)]"
                            }`}
                          >
                            +{pts}
                          </button>
                        ) : (
                          <span
                            className={`cyber-num shrink-0 rounded-lg px-2.5 py-1 text-xs font-black ${
                              pts === 10
                                ? "bg-emerald-600/20 text-emerald-500"
                                : pts === 5
                                ? "bg-amber-500/20 text-amber-500"
                                : "bg-[var(--th-surface-muted)] text-[var(--th-text-muted)]"
                            }`}
                          >
                            +{pts}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Host Commit + Next Random Letter Round */}
          {isHost ? (
            <div className="space-y-2">
              {!pointsCommitted && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCommitScores()}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-accent)] px-5 py-3.5 text-sm font-black text-[var(--th-accent-on)] transition active:scale-[0.98] glow-yellow"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>اعتماد النقاط وإضافتها للرصيد</span>
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleNextRound()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-5 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-[0.98] glow-cyan"
              >
                <Shuffle className="h-4 w-4" />
                <span>جولة جديدة بحرف عشوائي</span>
              </button>
            </div>
          ) : (
            <p className="text-center text-xs font-bold text-[var(--th-text-muted)]">
              {pointsCommitted
                ? "تم اعتماد النقاط! بانتظار المضيف لبدء جولة بحرف جديد..."
                : "المضيف يراجع النقاط الآن..."}
            </p>
          )}

          {pointsCommitted && onOpenSummary && (
            <button
              type="button"
              onClick={onOpenSummary}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-4 py-3 text-xs font-black text-[var(--th-p1-text)] transition active:scale-95"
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
