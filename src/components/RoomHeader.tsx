"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Award,
  Check,
  Copy,
  Crown,
  Flame,
  HeartHandshake,
  Layers,
  Link2,
  Phone,
  RefreshCw,
  ShieldCheck,
  User,
  Video,
} from "lucide-react";
import { CyberLogo } from "@/components/CyberLogo";
import { SectionSwitcher } from "@/components/SectionSwitcher";
import {
  isSpicyAllowedForSection,
  resolveRoomSection,
  type SectionId,
} from "@/lib/sections";
import type { UiCallState } from "@/hooks/useMediaCall";
import type { CallType, PlayerDoc, PlayerKey, RoomDoc } from "@/lib/types";

const ONLINE_THRESHOLD_MS = 35_000;

interface RoomHeaderProps {
  roomCode: string;
  room: RoomDoc;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
  myKey: PlayerKey;
  sectionBusy?: boolean;
  spicyBusy?: boolean;
  resyncing?: boolean;
  callState?: UiCallState;
  callType?: CallType;
  callBusy?: boolean;
  canStartCall?: boolean;
  onStartVoiceCall?: () => void;
  onStartVideoCall?: () => void;
  onChangeSection: (section: SectionId) => void;
  onToggleSpicy?: (enabled: boolean) => void;
  onResync?: () => Promise<void> | void;
  onOpenSummary?: () => void;
  onExit?: () => void;
}

function isPlayerOnline(
  player: PlayerDoc | null,
  isSelf: boolean,
  nowMs: number
): boolean {
  if (isSelf) {
    return typeof navigator !== "undefined" ? navigator.onLine : true;
  }
  if (!player) return false;
  const ts = player.lastSeen ?? player.joinedAt;
  if (!ts || typeof ts.toMillis !== "function") {
    return true;
  }
  return nowMs - ts.toMillis() <= ONLINE_THRESHOLD_MS;
}

export function RoomHeader({
  roomCode,
  room,
  players,
  myKey,
  sectionBusy = false,
  spicyBusy = false,
  resyncing = false,
  callState = "idle",
  callType = "voice",
  callBusy = false,
  canStartCall = false,
  onStartVoiceCall,
  onStartVideoCall,
  onChangeSection,
  onToggleSpicy,
  onResync,
  onOpenSummary,
  onExit,
}: RoomHeaderProps) {
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);
  const [justResynced, setJustResynced] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(id);
  }, []);

  const isHost = myKey === "p1";
  const hostDisplayName = players.p1?.name || room.hostName || "المضيف";
  const guestDisplayName = players.p2?.name || "بانتظار الضيف...";
  const activeSection: SectionId = resolveRoomSection(room);
  const allowSpicy = isSpicyAllowedForSection(activeSection);
  const spicyActive = allowSpicy && Boolean(room.spicyMode);

  const hostOnline = isPlayerOnline(players.p1, myKey === "p1", nowMs);
  const guestOnline = isPlayerOnline(players.p2, myKey === "p2", nowMs);

  async function copyText(text: string, type: "code" | "link") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      const el = document.createElement("textarea");
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 1800);
    }
  }

  function handleCopyLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/room/${roomCode}`;
    const inviteText = `ادخل معي غرفة "أسئلة وزارية" ⚡\nرقم الضيف: ${roomCode}\nالرابط المباشر: ${url}`;
    copyText(inviteText, "link");
  }

  async function handleResyncClick() {
    if (!onResync || resyncing) return;
    await onResync();
    setNowMs(Date.now());
    setJustResynced(true);
    setTimeout(() => setJustResynced(false), 1800);
  }

  return (
    <header className="cyber-card sticky top-2 z-30 space-y-2.5 rounded-2xl p-3 sm:p-3.5">
      {/* Row 1: Compact Adaptive Logo + Role Badge + Exit */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--th-border-subtle)] pb-2.5">
        <CyberLogo variant="compact" sectionOverride={activeSection} />

        <div className="flex items-center gap-1.5">
          {/* Role Badge */}
          <div
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-black ${
              isHost
                ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1-text)] glow-pink"
                : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] glow-cyan"
            }`}
          >
            {isHost ? (
              <>
                <Crown className="h-3.5 w-3.5" />
                <span>مضيف</span>
              </>
            ) : (
              <>
                <User className="h-3.5 w-3.5" />
                <span>ضيف</span>
              </>
            )}
          </div>

          {onExit && (
            <button
              type="button"
              onClick={onExit}
              title="العودة للرئيسية"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] px-2.5 py-1 text-[11px] font-bold text-[var(--th-text-secondary)] transition hover:border-[var(--th-p1-border)] hover:text-[var(--th-text)] active:scale-95"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span>خروج</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Room Code & Quick Utility Controls */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2.5 py-1">
          <span className="text-[10px] font-bold text-[var(--th-accent-text)] opacity-85">
            كود الغرفة
          </span>
          <span
            dir="ltr"
            className="cyber-num text-sm font-black text-[var(--th-accent-text)] text-glow-yellow"
          >
            {roomCode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => copyText(roomCode, "code")}
            title="نسخ رقم الغرفة"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] px-2 py-1.5 text-[11px] font-bold text-[var(--th-text)] transition hover:border-[var(--th-accent-border)] active:scale-95"
          >
            {copiedType === "code" ? (
              <Check className="h-3.5 w-3.5 text-[var(--th-accent-text)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedType === "code" ? "تم" : "نسخ"}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            title="نسخ رابط الدعوة للواتساب"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2 py-1.5 text-[11px] font-bold text-[var(--th-p2-text)] transition hover:opacity-90 active:scale-95"
          >
            {copiedType === "link" ? (
              <Check className="h-3.5 w-3.5 text-[var(--th-accent-text)]" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            <span>{copiedType === "link" ? "نُسخ!" : "الرابط"}</span>
          </button>

          {onResync && (
            <button
              type="button"
              onClick={handleResyncClick}
              disabled={resyncing}
              title="إعادة مزامنة الغرفة"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] px-2 py-1.5 text-[11px] font-bold text-[var(--th-text-secondary)] transition hover:border-[var(--th-p2-border)] hover:text-[var(--th-text)] active:scale-95"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${resyncing ? "animate-spin text-[var(--th-p2)]" : ""}`}
              />
              <span>{justResynced ? "تحدّث ✓" : "مزامنة"}</span>
            </button>
          )}

          {onStartVoiceCall && (
            <button
              type="button"
              onClick={onStartVoiceCall}
              disabled={!canStartCall || callBusy || callState !== "idle"}
              title={
                !canStartCall
                  ? "بانتظار دخول الطرف الآخر للغرفة"
                  : callState !== "idle"
                  ? "هناك مكالمة نشطة حالياً"
                  : "بدء مكالمة صوتية مباشرة"
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-black transition active:scale-95 disabled:opacity-55 ${
                callState === "connected" && callType === "voice"
                  ? "border-emerald-500 bg-emerald-500/20 text-emerald-500"
                  : callState !== "idle" && callType === "voice"
                  ? "border-[var(--th-p2)] bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] animate-pulse"
                  : "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] hover:opacity-90"
              }`}
            >
              <Phone className="h-3.5 w-3.5" />
              <span>صوتي</span>
            </button>
          )}

          {onStartVideoCall && (
            <button
              type="button"
              onClick={onStartVideoCall}
              disabled={!canStartCall || callBusy || callState !== "idle"}
              title={
                !canStartCall
                  ? "بانتظار دخول الطرف الآخر للغرفة"
                  : callState !== "idle"
                  ? "هناك مكالمة نشطة حالياً"
                  : "بدء مكالمة فيديو مباشرة"
              }
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-[11px] font-black transition active:scale-95 disabled:opacity-55 ${
                callState === "connected" && callType === "video"
                  ? "border-emerald-500 bg-emerald-500/20 text-emerald-500"
                  : callState !== "idle" && callType === "video"
                  ? "border-[var(--th-p1)] bg-[var(--th-p1-soft)] text-[var(--th-p1-text)] animate-pulse"
                  : "border-[var(--th-p1-border)] bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              <span>فيديو</span>
            </button>
          )}

          {onOpenSummary && (
            <button
              type="button"
              onClick={onOpenSummary}
              title="عرض ملخص الجلسة"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2 py-1.5 text-[11px] font-black text-[var(--th-accent-text)] transition hover:opacity-90 active:scale-95"
            >
              <Award className="h-3.5 w-3.5" />
              <span>الملخص</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 3: Players with Live Presence Indicators & Scoreboard */}
      <div className="grid grid-cols-3 gap-2">
        {/* Host Score + Presence (p1) */}
        <div
          className={`flex flex-col items-center rounded-xl border px-2 py-1.5 ${
            myKey === "p1"
              ? "border-[var(--th-p1-border)] bg-[var(--th-p1-soft)]"
              : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)]"
          }`}
        >
          <span className="max-w-full truncate text-[11px] font-bold text-[var(--th-p1-text)]">
            {hostDisplayName}
          </span>
          <span className="cyber-num text-base font-black leading-tight text-[var(--th-p1)]">
            {room.scores?.p1 ?? 0}
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-extrabold">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                hostOnline ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
              }`}
            />
            <span
              className={
                hostOnline ? "text-emerald-500" : "text-[var(--th-text-muted)]"
              }
            >
              {hostOnline ? "متصل" : "غير متصل"}
            </span>
          </span>
        </div>

        {/* Compatibility / Match Counter */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2 py-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--th-accent-text)]">
            <HeartHandshake className="h-3 w-3" />
            <span>التوافق</span>
          </span>
          <span className="cyber-num text-lg font-black text-[var(--th-accent-text)] text-glow-yellow">
            {room.scores?.matchCount ?? 0}
          </span>
        </div>

        {/* Guest Score + Presence (p2) */}
        <div
          className={`flex flex-col items-center rounded-xl border px-2 py-1.5 ${
            myKey === "p2"
              ? "border-[var(--th-p2-border)] bg-[var(--th-p2-soft)]"
              : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)]"
          }`}
        >
          <span className="max-w-full truncate text-[11px] font-bold text-[var(--th-p2-text)]">
            {guestDisplayName}
          </span>
          <span className="cyber-num text-base font-black leading-tight text-[var(--th-p2)]">
            {room.scores?.p2 ?? 0}
          </span>
          <span className="mt-0.5 inline-flex items-center gap-1 text-[9px] font-extrabold">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                guestOnline ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
              }`}
            />
            <span
              className={
                guestOnline ? "text-emerald-500" : "text-[var(--th-text-muted)]"
              }
            >
              {guestOnline ? "متصل" : "غير متصل"}
            </span>
          </span>
        </div>
      </div>

      {/* Row 4: Section Switcher (Couples / Boys / Girls) + Spicy Mode Level Control */}
      <div className="space-y-2 border-t border-[var(--th-border-subtle)] pt-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[var(--th-text-muted)]">
            <Layers className="h-3.5 w-3.5 text-[var(--th-p1)]" />
            <span>القسم</span>
          </span>
          <div className={isHost ? "flex-1 max-w-[260px]" : ""}>
            <SectionSwitcher
              compact
              value={activeSection}
              disabled={sectionBusy}
              readOnly={!isHost}
              onChange={onChangeSection}
            />
          </div>
        </div>

        {/* Spicy Questions Pack Toggle (strictly hidden in Kids section) */}
        {allowSpicy && (
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[var(--th-text-muted)]">
              <Flame className="h-3.5 w-3.5 text-[var(--th-p1)]" />
              <span>حزمة «محرج جداً»</span>
            </span>

            {isHost && onToggleSpicy ? (
              <button
                type="button"
                disabled={spicyBusy}
                onClick={() => onToggleSpicy(!spicyActive)}
                aria-pressed={spicyActive}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-[11px] font-black transition active:scale-95 disabled:opacity-60 ${
                  spicyActive
                    ? "border-[var(--th-p1)] bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
                    : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-secondary)] hover:border-[var(--th-p1-border)] hover:text-[var(--th-text)]"
                }`}
              >
                {spicyActive ? (
                  <>
                    <Flame className="h-3.5 w-3.5" />
                    <span>مفعّلة (جريء) • إيقاف</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--th-p2-text)]" />
                    <span>عادي • تفعيل محرج جداً</span>
                  </>
                )}
              </button>
            ) : (
              <span
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-[11px] font-black ${
                  spicyActive
                    ? "border-[var(--th-p1)] bg-[var(--th-p1-soft)] text-[var(--th-p1-text)]"
                    : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-muted)]"
                }`}
              >
                {spicyActive ? (
                  <>
                    <Flame className="h-3 w-3" />
                    <span>محرج جداً مفعّل</span>
                  </>
                ) : (
                  <span>المستوى العادي</span>
                )}
              </span>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
