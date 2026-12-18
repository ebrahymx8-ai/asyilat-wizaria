"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  Crown,
  HeartHandshake,
  Link2,
  Palette,
  User,
} from "lucide-react";
import { CyberLogo } from "@/components/CyberLogo";
import { ThemeSwitcher } from "@/components/ThemeSwitcher";
import { DEFAULT_THEME, isValidTheme, type ThemeId } from "@/lib/themes";
import type { PlayerDoc, PlayerKey, RoomDoc } from "@/lib/types";

interface RoomHeaderProps {
  roomCode: string;
  room: RoomDoc;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
  myKey: PlayerKey;
  themeBusy?: boolean;
  onChangeTheme: (theme: ThemeId) => void;
  onExit?: () => void;
}

export function RoomHeader({
  roomCode,
  room,
  players,
  myKey,
  themeBusy = false,
  onChangeTheme,
  onExit,
}: RoomHeaderProps) {
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);

  const isHost = myKey === "p1";
  const hostDisplayName = players.p1?.name || room.hostName || "المضيف";
  const guestDisplayName = players.p2?.name || "بانتظار الضيف...";
  const activeTheme: ThemeId = isValidTheme(room.theme)
    ? room.theme
    : DEFAULT_THEME;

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

  return (
    <header className="cyber-card sticky top-2 z-30 space-y-2.5 rounded-2xl p-3 sm:p-3.5">
      {/* Row 1: Compact Dynamic Logo + Role Badge + Exit */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--th-border-subtle)] pb-2.5">
        <CyberLogo variant="compact" />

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

      {/* Row 2: Room Code & Copy Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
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

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => copyText(roomCode, "code")}
            title="نسخ رقم الغرفة"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-muted)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--th-text)] transition hover:border-[var(--th-accent-border)] hover:text-[var(--th-accent-text)] active:scale-95"
          >
            {copiedType === "code" ? (
              <Check className="h-3.5 w-3.5 text-[var(--th-accent-text)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            <span>{copiedType === "code" ? "تم" : "نسخ الرقم"}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyLink}
            title="نسخ رابط الدعوة للواتساب"
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--th-p2-text)] transition hover:opacity-90 active:scale-95"
          >
            {copiedType === "link" ? (
              <Check className="h-3.5 w-3.5 text-[var(--th-accent-text)]" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            <span>{copiedType === "link" ? "نُسخ!" : "الرابط"}</span>
          </button>
        </div>
      </div>

      {/* Row 3: Players & Live Scoreboard */}
      <div className="grid grid-cols-3 gap-2">
        {/* Host Score (p1) */}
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
          <span className="cyber-num text-base font-black text-[var(--th-p1)]">
            {room.scores?.p1 ?? 0}
          </span>
        </div>

        {/* Compatibility / Match Counter */}
        <div className="flex flex-col items-center rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2 py-1.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--th-accent-text)]">
            <HeartHandshake className="h-3 w-3" />
            <span>التوافق</span>
          </span>
          <span className="cyber-num text-base font-black text-[var(--th-accent-text)] text-glow-yellow">
            {room.scores?.matchCount ?? 0}
          </span>
        </div>

        {/* Guest Score (p2) */}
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
          <span className="cyber-num text-base font-black text-[var(--th-p2)]">
            {room.scores?.p2 ?? 0}
          </span>
        </div>
      </div>

      {/* Row 4: Room Theme Switcher (Host controls synced room theme; Guest sees active theme) */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--th-border-subtle)] pt-2">
        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[var(--th-text-muted)]">
          <Palette className="h-3.5 w-3.5 text-[var(--th-p1)]" />
          <span>ثيم الغرفة</span>
        </span>
        <div className={isHost ? "flex-1 max-w-[260px]" : ""}>
          <ThemeSwitcher
            compact
            value={activeTheme}
            disabled={themeBusy}
            readOnly={!isHost}
            onChange={onChangeTheme}
          />
        </div>
      </div>
    </header>
  );
}
