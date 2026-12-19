"use client";

import React from "react";
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneIncoming,
  PhoneOff,
  X,
} from "lucide-react";
import type { UiCallState } from "@/hooks/useVoiceCall";

interface VoiceCallBarProps {
  callState: UiCallState;
  incomingCallerName: string;
  partnerName: string;
  isMuted: boolean;
  durationSec: number;
  error: string | null;
  busy: boolean;
  remoteAudioRef: React.RefObject<HTMLAudioElement | null>;
  onAccept: () => void;
  onReject: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onClearError: () => void;
}

function formatDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VoiceCallBar({
  callState,
  incomingCallerName,
  partnerName,
  isMuted,
  durationSec,
  error,
  busy,
  remoteAudioRef,
  onAccept,
  onReject,
  onHangUp,
  onToggleMute,
  onClearError,
}: VoiceCallBarProps) {
  return (
    <>
      {/* Hidden Remote Audio Element for WebRTC Playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Microphone / Connection Error Alert */}
      {error && (
        <div className="cyber-card-pink animate-fade-in-up flex items-start justify-between gap-2.5 rounded-2xl p-3 text-xs font-bold text-[var(--th-p1-banner-text)]">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--th-p1)]" />
            <p className="leading-relaxed">{error}</p>
          </div>
          <button
            type="button"
            onClick={onClearError}
            aria-label="إغلاق التنبيه"
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--th-surface-alt)] text-[var(--th-text-muted)] hover:text-[var(--th-text)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Floating Incoming Call Ringing Banner */}
      {callState === "incoming" && (
        <div
          role="alertdialog"
          aria-label="مكالمة صوتية واردة"
          className="cyber-card animate-fade-in-up fixed top-3 inset-x-3 z-50 mx-auto max-w-md rounded-2xl border-2 border-[var(--th-p1)] p-3.5 shadow-2xl glow-pink"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--th-p1)] text-[var(--th-p1-on)] animate-pulse glow-pink">
                <PhoneIncoming className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-[var(--th-p1-text)]">
                  مكالمة صوتية واردة...
                </p>
                <p className="truncate text-sm font-black text-[var(--th-text)]">
                  {incomingCallerName || partnerName}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={onAccept}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-emerald-500 active:scale-95 disabled:opacity-60"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Phone className="h-4 w-4" />
                )}
                <span>قبول</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onReject}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-rose-500 active:scale-95 disabled:opacity-60"
              >
                <PhoneOff className="h-4 w-4" />
                <span>رفض</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active / Connecting / Calling Bar */}
      {(callState === "calling" ||
        callState === "connecting" ||
        callState === "connected") && (
        <div className="cyber-card animate-fade-in-up flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 border-[var(--th-p2)] px-3.5 py-2.5 glow-cyan">
          {/* Status & Timer */}
          <div className="flex items-center gap-2.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                callState === "connected"
                  ? "bg-emerald-500/20 text-emerald-500"
                  : "bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] animate-pulse"
              }`}
            >
              {callState === "connected" ? (
                <Phone className="h-4 w-4" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
            </span>

            <div>
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    callState === "connected"
                      ? "bg-emerald-500 animate-pulse"
                      : "bg-amber-400 animate-ping"
                  }`}
                />
                <span className="text-xs font-black text-[var(--th-text)]">
                  {callState === "calling"
                    ? `جاري الاتصال بـ ${partnerName}...`
                    : callState === "connecting"
                    ? "جاري الربط الصوتي..."
                    : `متصل مع ${partnerName}`}
                </span>
              </div>

              <div className="mt-0.5 flex items-center gap-2 text-[11px] font-bold text-[var(--th-text-muted)]">
                {callState === "connected" ? (
                  <span
                    dir="ltr"
                    className="cyber-num font-black text-[var(--th-accent-text)]"
                  >
                    {formatDuration(durationSec)}
                  </span>
                ) : (
                  <span>مكالمة صوتية مباشرة</span>
                )}
                {isMuted && (
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.2 text-[10px] font-black text-rose-500">
                    المايك مكتوم
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Mute & Hang Up Controls */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleMute}
              title={isMuted ? "تشغيل الميكروفون" : "كتم الميكروفون"}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-black transition active:scale-95 ${
                isMuted
                  ? "border-amber-500 bg-amber-500/20 text-amber-500"
                  : "border-[var(--th-border)] bg-[var(--th-surface-alt)] text-[var(--th-text)] hover:border-[var(--th-p2)]"
              }`}
            >
              {isMuted ? (
                <>
                  <MicOff className="h-3.5 w-3.5" />
                  <span>إلغاء الكتم</span>
                </>
              ) : (
                <>
                  <Mic className="h-3.5 w-3.5" />
                  <span>كتم</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onHangUp}
              title="إنهاء المكالمة"
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white shadow-sm transition hover:bg-rose-500 active:scale-95"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              <span>إنهاء</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
