"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Download,
  HeartHandshake,
  Loader2,
  Send,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { CyberLogo } from "@/components/CyberLogo";
import {
  getSectionMeta,
  resolveRoomSection,
  type SectionId,
} from "@/lib/sections";
import { getPlayerScore } from "@/lib/gameService";
import type { PlayerDoc, RoomDoc, SharedHighlight } from "@/lib/types";

interface SessionSummaryModalProps {
  open: boolean;
  onClose: () => void;
  roomCode: string;
  room: RoomDoc;
  hostName: string;
  guestName: string;
  playersList?: PlayerDoc[];
}

const GAME_LABELS: Record<SharedHighlight["game"], string> = {
  who_is_more: "مين أكثر؟",
  would_you_rather: "وش تختار؟",
  mind_meld: "تخمين الإجابة",
};

interface CanvasThemeColors {
  bg: string;
  card: string;
  cardAlt: string;
  border: string;
  text: string;
  muted: string;
  p1: string;
  p2: string;
  accent: string;
  accentSoft: string;
}

const CANVAS_PALETTES: Record<SectionId, CanvasThemeColors> = {
  couples: {
    bg: "#18070C",
    card: "#290C16",
    cardAlt: "#3B1020",
    border: "#FB7185",
    text: "#FFF5F7",
    muted: "#F5D0DA",
    p1: "#E11D48",
    p2: "#FB7185",
    accent: "#FCD34D",
    accentSoft: "rgba(252, 211, 77, 0.15)",
  },
  boys: {
    bg: "#F2F7FF",
    card: "#FFFFFF",
    cardAlt: "#EAF2FF",
    border: "#2563EB",
    text: "#0B192C",
    muted: "#283C57",
    p1: "#1D4ED8",
    p2: "#0284C7",
    accent: "#0F295C",
    accentSoft: "#FEF3C7",
  },
  girls: {
    bg: "#FFF5FA",
    card: "#FFFFFF",
    cardAlt: "#FFF0F7",
    border: "#EC4899",
    text: "#2B1424",
    muted: "#59324D",
    p1: "#DB2777",
    p2: "#9D174D",
    accent: "#BE185D",
    accentSoft: "#FCE7F3",
  },
  kids: {
    bg: "#F8FCFF",
    card: "#FFFFFF",
    cardAlt: "#F0F9FF",
    border: "#38BDF8",
    text: "#14213D",
    muted: "#334E68",
    p1: "#0284C7",
    p2: "#F43F5E",
    accent: "#D97706",
    accentSoft: "#FEF3C7",
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateText(text: string, maxLen: number): string {
  const clean = text.trim();
  return clean.length > maxLen ? `${clean.slice(0, maxLen - 1)}…` : clean;
}

export function SessionSummaryModal({
  open,
  onClose,
  roomCode,
  room,
  hostName,
  guestName,
  playersList = [],
}: SessionSummaryModalProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const activeSection: SectionId = resolveRoomSection(room);
  const sectionMeta = getSectionMeta(activeSection);
  const isGroupMode = activeSection !== "couples" && playersList.length > 2;

  const p1Score = getPlayerScore(room.scores, "p1");
  const p2Score = getPlayerScore(room.scores, "p2");
  const matchCount = room.scores?.matchCount ?? 0;

  const rankedPlayers = useMemo(() => {
    if (!isGroupMode) return [];
    return playersList
      .map((p, idx) => {
        const key = p.id ?? `p${idx + 1}`;
        return {
          key,
          name: p.name || (key === "p1" ? hostName : `لاعب ${idx + 1}`),
          score: getPlayerScore(room.scores, key),
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [isGroupMode, playersList, room.scores, hostName]);
  const stats = room.sessionStats;
  const totalRounds = stats?.totalRounds ?? 0;
  const compatibilityRounds = stats?.compatibilityRounds ?? 0;

  const compatibilityPercent = useMemo(() => {
    if (compatibilityRounds > 0) {
      return Math.min(100, Math.round((matchCount / compatibilityRounds) * 100));
    }
    if (matchCount > 0) return 100;
    return 0;
  }, [compatibilityRounds, matchCount]);

  const compatibilityVerdict = useMemo(() => {
    if (compatibilityRounds === 0 && matchCount === 0) {
      return "العبوا أسئلة التوافق لتظهر النسبة! ✨";
    }
    if (compatibilityPercent >= 80) return "توافق أسطوري! تفكيركم واحد 💘";
    if (compatibilityPercent >= 55) return "انسجام رائع ومليء بالضحك ⚡";
    return "اختلاف لطيف يزيد الجلسة حماساً 🔥";
  }, [compatibilityPercent, compatibilityRounds, matchCount]);

  const winnerInfo = useMemo(() => {
    if (isGroupMode && rankedPlayers.length > 0) {
      const top = rankedPlayers[0];
      const second = rankedPlayers[1];
      if (top.score === 0) {
        return {
          title: "جلسة جماعية بدون نقاط بعد",
          subtitle: `${rankedPlayers.length} لاعبين في الغرفة`,
          winnerKey: "tie" as string,
        };
      }
      const tiedTop = rankedPlayers.filter((p) => p.score === top.score);
      if (tiedTop.length > 1) {
        return {
          title: `تعادل في الصدارة: ${tiedTop.map((p) => p.name).join(" و ")}`,
          subtitle: `برصيد ${top.score} نقطة لكل منهم`,
          winnerKey: "tie" as string,
        };
      }
      return {
        title: `المتصدر: ${top.name}`,
        subtitle: second
          ? `تقدّم بفارق ${top.score - second.score} نقطة`
          : `برصيد ${top.score} نقطة`,
        winnerKey: top.key,
      };
    }

    if (p1Score === 0 && p2Score === 0) {
      return {
        title: "جلسة ودّية بدون نقاط بعد",
        subtitle: "كل جولة تضيف نقاطاً جديدة للطرفين",
        winnerKey: "tie" as string,
      };
    }
    if (p1Score > p2Score) {
      return {
        title: `الأعلى نقاطاً: ${hostName}`,
        subtitle: `تقدّم بفارق ${p1Score - p2Score} نقطة`,
        winnerKey: "p1" as string,
      };
    }
    if (p2Score > p1Score) {
      return {
        title: `الأعلى نقاطاً: ${guestName}`,
        subtitle: `تقدّم بفارق ${p2Score - p1Score} نقطة`,
        winnerKey: "p2" as string,
      };
    }
    return {
      title: `تعادل مثالي بين ${hostName} و ${guestName}!`,
      subtitle: `كلاكما بنفس الرصيد (${p1Score} نقطة)`,
      winnerKey: "tie" as string,
    };
  }, [isGroupMode, rankedPlayers, p1Score, p2Score, hostName, guestName]);

  const topHighlights = useMemo(() => {
    const all = stats?.highlights ?? [];
    const matchedFirst = [
      ...all.filter((h) => h.matched),
      ...all.filter((h) => !h.matched),
    ];
    return matchedFirst.slice(0, 4);
  }, [stats?.highlights]);

  const formattedShareText = useMemo(() => {
    const playersHeader = isGroupMode
      ? `👥 ${rankedPlayers.map((p) => p.name).join(" • ")} (غرفة ${roomCode})`
      : `👥 ${hostName} × ${guestName} (غرفة ${roomCode})`;
    const scoresLine = isGroupMode
      ? `📊 النقاط: ${rankedPlayers.map((p) => `${p.name} (${p.score})`).join(" — ")}`
      : `📊 النقاط: ${hostName} (${p1Score}) — ${guestName} (${p2Score})`;

    const lines: string[] = [
      `✨ ملخص جلستنا في «أسئلة وزارية» (${sectionMeta.label} ${sectionMeta.emoji}) ✨`,
      playersHeader,
      ``,
      `💖 نسبة التوافق: ${compatibilityPercent}% (${matchCount} تطابق)`,
      `🏆 ${winnerInfo.title}`,
      scoresLine,
    ];

    if (topHighlights.length > 0) {
      lines.push(``, `🌟 أبرز الإجابات المشتركة:`);
      topHighlights.slice(0, 3).forEach((h) => {
        const icon = h.matched ? "✅" : "💬";
        lines.push(
          `${icon} [${GAME_LABELS[h.game]}] ${truncateText(h.question, 62)}`
        );
        if (h.matched) {
          lines.push(`   اتفقنا على: «${truncateText(h.p1Answer, 48)}»`);
        } else {
          lines.push(
            `   ${hostName}: «${truncateText(h.p1Answer, 26)}» | ${guestName}: «${truncateText(h.p2Answer, 26)}»`
          );
        }
      });
    }

    return lines.join("\n");
  }, [
    isGroupMode,
    rankedPlayers,
    sectionMeta.label,
    sectionMeta.emoji,
    hostName,
    guestName,
    roomCode,
    compatibilityPercent,
    matchCount,
    winnerInfo.title,
    p1Score,
    p2Score,
    topHighlights,
  ]);

  if (!open) return null;

  async function handleCopySummary() {
    try {
      await navigator.clipboard.writeText(formattedShareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const el = document.createElement("textarea");
      el.value = formattedShareText;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  async function handleQuickShare() {
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "ملخص جلسة أسئلة وزارية",
          text: formattedShareText,
        });
        return;
      } catch {
        // User cancelled or unsupported; fallback to WhatsApp
      }
    }
    const url = `https://wa.me/?text=${encodeURIComponent(formattedShareText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  async function handleDownloadImage() {
    if (downloading) return;
    setDownloading(true);
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      const palette = CANVAS_PALETTES[activeSection];
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Background
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Ambient radial highlights
      const grad1 = ctx.createRadialGradient(180, 180, 20, 180, 180, 420);
      grad1.addColorStop(0, `${palette.p1}28`);
      grad1.addColorStop(1, "transparent");
      ctx.fillStyle = grad1;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const grad2 = ctx.createRadialGradient(900, 1140, 20, 900, 1140, 460);
      grad2.addColorStop(0, `${palette.p2}26`);
      grad2.addColorStop(1, "transparent");
      ctx.fillStyle = grad2;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Outer Frame Card
      drawRoundedRect(ctx, 56, 56, 968, 1238, 44);
      ctx.fillStyle = palette.card;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = palette.border;
      ctx.stroke();

      ctx.direction = "rtl";
      ctx.textAlign = "center";

      // Header Title
      ctx.fillStyle = palette.p1;
      ctx.font = '800 32px "Cairo", system-ui, sans-serif';
      ctx.fillText(`ملخص الجلسة • ${sectionMeta.label}`, 540, 134);

      ctx.fillStyle = palette.text;
      ctx.font = '900 62px "Cairo", system-ui, sans-serif';
      ctx.fillText("أسئلة وزارية", 540, 208);

      ctx.fillStyle = palette.muted;
      ctx.font = '700 32px "Cairo", system-ui, sans-serif';
      ctx.fillText(`${hostName}  ×  ${guestName}  •  غرفة ${roomCode}`, 540, 266);

      // Compatibility Card
      drawRoundedRect(ctx, 108, 306, 864, 210, 32);
      ctx.fillStyle = palette.accentSoft;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = palette.accent;
      ctx.stroke();

      ctx.fillStyle = palette.accent;
      ctx.font = '900 92px "Cairo", system-ui, sans-serif';
      ctx.fillText(`${compatibilityPercent}%`, 540, 412);

      ctx.fillStyle = palette.text;
      ctx.font = '800 30px "Cairo", system-ui, sans-serif';
      ctx.fillText(
        `نسبة التوافق الإجمالية • ${matchCount} تطابق`,
        540,
        466
      );

      // Winner + Scores Row
      drawRoundedRect(ctx, 108, 548, 864, 152, 28);
      ctx.fillStyle = palette.cardAlt;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.p1;
      ctx.stroke();

      ctx.fillStyle = palette.p1;
      ctx.font = '900 36px "Cairo", system-ui, sans-serif';
      ctx.fillText(`🏆 ${winnerInfo.title}`, 540, 608);

      ctx.fillStyle = palette.text;
      ctx.font = '800 30px "Cairo", system-ui, sans-serif';
      const canvasScoreText = isGroupMode
        ? rankedPlayers
            .slice(0, 4)
            .map((p) => `${p.name}: ${p.score}`)
            .join("  •  ")
        : `${hostName}: ${p1Score} نقطة    |    ${guestName}: ${p2Score} نقطة`;
      ctx.fillText(truncateText(canvasScoreText, 56), 540, 668);

      // Highlights Section
      ctx.textAlign = "right";
      ctx.fillStyle = palette.p2;
      ctx.font = '900 32px "Cairo", system-ui, sans-serif';
      ctx.fillText("أبرز الإجابات المشتركة:", 956, 766);

      const list = topHighlights.slice(0, 3);
      if (list.length === 0) {
        drawRoundedRect(ctx, 108, 796, 864, 140, 24);
        ctx.fillStyle = palette.cardAlt;
        ctx.fill();
        ctx.textAlign = "center";
        ctx.fillStyle = palette.muted;
        ctx.font = '700 28px "Cairo", system-ui, sans-serif';
        ctx.fillText(
          `أكملتم ${totalRounds} جولة ممتعة معاً! جرّبوا ألعاب التوافق لتوثيق إجاباتكم`,
          540,
          878
        );
      } else {
        list.forEach((item, idx) => {
          const boxY = 794 + idx * 140;
          drawRoundedRect(ctx, 108, boxY, 864, 122, 22);
          ctx.fillStyle = palette.cardAlt;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = item.matched ? palette.accent : palette.border;
          ctx.stroke();

          ctx.textAlign = "right";
          ctx.fillStyle = palette.text;
          ctx.font = '800 26px "Cairo", system-ui, sans-serif';
          ctx.fillText(
            `${item.matched ? "💖" : "💬"} ${truncateText(item.question, 54)}`,
            946,
            boxY + 46
          );

          ctx.fillStyle = item.matched ? palette.accent : palette.muted;
          ctx.font = '700 24px "Cairo", system-ui, sans-serif';
          const ansLine = item.matched
            ? `اتفقنا على: ${truncateText(item.p1Answer, 48)}`
            : `${hostName}: ${truncateText(item.p1Answer, 22)} • ${guestName}: ${truncateText(item.p2Answer, 22)}`;
          ctx.fillText(ansLine, 946, boxY + 92);
        });
      }

      // Footer Brand Stamp
      ctx.textAlign = "center";
      ctx.fillStyle = palette.muted;
      ctx.font = '700 24px "Cairo", system-ui, sans-serif';
      ctx.fillText("أسئلة وزارية • لعبة ثنائية لحظية أونلاين", 540, 1254);

      const dataUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `asyilat-wizaria-${roomCode}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3.5 backdrop-blur-md animate-fade-in-up"
      role="dialog"
      aria-modal="true"
      aria-label="ملخص الجلسة"
    >
      <div className="cyber-card relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl p-5 space-y-4">
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق الملخص"
          className="absolute top-4 left-4 inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-secondary)] transition hover:text-[var(--th-text)] active:scale-95"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex flex-col items-center pt-1 text-center">
          <CyberLogo variant="compact" />
          <h2 className="mt-2 text-xl font-black text-[var(--th-text)]">
            بطاقة ملخص الجلسة
          </h2>
          <p className="text-xs font-bold text-[var(--th-text-muted)]">
            {isGroupMode
              ? `${rankedPlayers.length} لاعبين • ${totalRounds} جولة مكتملة`
              : `${hostName} × ${guestName} • ${totalRounds} جولة مكتملة`}
          </p>
        </div>

        {/* Compatibility Percentage Card */}
        <div className="rounded-2xl border-2 border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] p-4 text-center glow-yellow">
          <div className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--th-accent-text)]">
            <HeartHandshake className="h-4 w-4" />
            <span>نسبة التوافق الإجمالية</span>
          </div>
          <div
            dir="ltr"
            className="cyber-num mt-1 text-5xl font-black text-[var(--th-accent-text)] text-glow-yellow"
          >
            {compatibilityPercent}%
          </div>
          <div className="mx-auto mt-2.5 h-2.5 w-full max-w-[240px] overflow-hidden rounded-full bg-[var(--th-surface-alt)]">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${compatibilityPercent}%`,
                backgroundColor: "var(--th-accent)",
              }}
            />
          </div>
          <p className="mt-2 text-xs font-extrabold text-[var(--th-text)]">
            {compatibilityVerdict}
          </p>
        </div>

        {/* Winner & Scores Card */}
        <div className="rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-sm font-black text-[var(--th-text)]">
            <Trophy className="h-5 w-5 text-[var(--th-p1)]" />
            <span>{winnerInfo.title}</span>
          </div>
          <p className="text-[11px] font-bold text-[var(--th-p1-banner-text)]">
            {winnerInfo.subtitle}
          </p>

          {isGroupMode ? (
            <div className="grid grid-cols-2 gap-2 pt-1">
              {rankedPlayers.map((p, idx) => (
                <div
                  key={p.key}
                  className={`flex items-center justify-between rounded-xl border px-3 py-2 ${
                    idx === 0 && p.score > 0
                      ? "border-[var(--th-accent-border)] bg-[var(--th-surface)]"
                      : "border-[var(--th-border-subtle)] bg-[var(--th-surface)]"
                  }`}
                >
                  <span className="truncate text-[11px] font-bold text-[var(--th-text)]">
                    {winnerInfo.winnerKey === p.key && (
                      <Crown className="ml-1 inline h-3 w-3 text-[var(--th-p1)]" />
                    )}
                    {p.name}
                  </span>
                  <span className="cyber-num text-sm font-black text-[var(--th-p1)]">
                    {p.score}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-surface)] p-2">
                <p className="truncate text-[11px] font-bold text-[var(--th-p1-text)]">
                  {winnerInfo.winnerKey === "p1" && (
                    <Crown className="ml-1 inline h-3 w-3" />
                  )}
                  {hostName}
                </p>
                <p className="cyber-num text-lg font-black text-[var(--th-p1)]">
                  {p1Score}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-surface)] p-2">
                <p className="text-[11px] font-bold text-[var(--th-accent-text)]">
                  توافقات
                </p>
                <p className="cyber-num text-lg font-black text-[var(--th-accent-text)]">
                  {matchCount}
                </p>
              </div>

              <div className="rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-surface)] p-2">
                <p className="truncate text-[11px] font-bold text-[var(--th-p2-text)]">
                  {winnerInfo.winnerKey === "p2" && (
                    <Crown className="ml-1 inline h-3 w-3" />
                  )}
                  {guestName}
                </p>
                <p className="cyber-num text-lg font-black text-[var(--th-p2)]">
                  {p2Score}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Shared Highlights */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <h3 className="inline-flex items-center gap-1.5 text-xs font-black text-[var(--th-text)]">
              <Sparkles className="h-3.5 w-3.5 text-[var(--th-p2-text)]" />
              <span>أبرز الإجابات المشتركة</span>
            </h3>
            <span className="text-[10px] font-bold text-[var(--th-text-muted)]">
              {topHighlights.length} إجابات موثّقة
            </span>
          </div>

          {topHighlights.length === 0 ? (
            <div className="rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] p-4 text-center text-xs font-bold text-[var(--th-text-muted)]">
              لم تُكشف إجابات أسئلة بعد — العبوا «مين أكثر؟» أو «وش تختار؟» أو
              «تخمين الإجابة» لتظهر أبرز لحظاتكم هنا!
            </div>
          ) : (
            <div className="space-y-2">
              {topHighlights.map((h, i) => (
                <div
                  key={`${h.createdAt}-${i}`}
                  className={`rounded-2xl border p-3 text-right ${
                    h.matched
                      ? "border-[var(--th-accent-border)] bg-[var(--th-accent-soft)]"
                      : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black text-[var(--th-p2-text)]">
                      {GAME_LABELS[h.game]}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        h.matched
                          ? "bg-[var(--th-accent)] text-[var(--th-accent-on)]"
                          : "bg-[var(--th-surface-muted)] text-[var(--th-text-muted)]"
                      }`}
                    >
                      {h.matched ? "تطابق ✓" : "إجابتان"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-extrabold leading-relaxed text-[var(--th-text)]">
                    {truncateText(h.question, 95)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                    {h.matched ? (
                      <span className="text-[var(--th-accent-text)]">
                        اتفقتم على: «{truncateText(h.p1Answer, 60)}»
                      </span>
                    ) : (
                      <>
                        <span className="text-[var(--th-p1-text)]">
                          {hostName}: «{truncateText(h.p1Answer, 34)}»
                        </span>
                        <span className="text-[var(--th-text-muted)]">•</span>
                        <span className="text-[var(--th-p2-text)]">
                          {guestName}: «{truncateText(h.p2Answer, 34)}»
                        </span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Share & Download Actions */}
        <div className="space-y-2 pt-1">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopySummary}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-3.5 py-3 text-xs font-black text-[var(--th-accent-text)] transition active:scale-95"
            >
              {copied ? (
                <Check className="h-4 w-4" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>{copied ? "تم النسخ!" : "نسخ الملخص"}</span>
            </button>

            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadImage}
              className="flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-3.5 py-3 text-xs font-black text-[var(--th-p1-text)] transition active:scale-95 disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>{downloading ? "جاري الحفظ..." : "تحميل كصورة"}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleQuickShare}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-4 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-[0.98] glow-cyan"
          >
            <Send className="h-4 w-4" />
            <span>مشاركة الملخص عبر واتساب</span>
          </button>
        </div>
      </div>
    </div>
  );
}
