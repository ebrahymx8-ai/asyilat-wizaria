"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneIncoming,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import type { FacingMode, UiCallState } from "@/hooks/useMediaCall";
import type { CallType } from "@/lib/types";

interface VideoCallOverlayProps {
  callState: UiCallState;
  callType: CallType;
  incomingCallerName: string;
  partnerName: string;
  isMuted: boolean;
  isCameraOff: boolean;
  facingMode: FacingMode;
  switchingCamera: boolean;
  durationSec: number;
  error: string | null;
  busy: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  onAccept: () => void;
  onReject: () => void;
  onHangUp: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onSwitchCamera: () => void;
  onClearError: () => void;
}

function formatDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function VideoCallOverlay({
  callState,
  callType,
  incomingCallerName,
  partnerName,
  isMuted,
  isCameraOff,
  facingMode,
  switchingCamera,
  durationSec,
  error,
  busy,
  localStream,
  remoteStream,
  onAccept,
  onReject,
  onHangUp,
  onToggleMute,
  onToggleCamera,
  onSwitchCamera,
  onClearError,
}: VideoCallOverlayProps) {
  const [minimized, setMinimized] = useState(false);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  const isActiveCall =
    callState === "calling" ||
    callState === "connecting" ||
    callState === "connected";
  const isVideoActive = isActiveCall && callType === "video";
  const isVoiceActive = isActiveCall && callType === "voice";

  // Reset minimized state when a new call starts
  useEffect(() => {
    if (callState === "idle") {
      setMinimized(false);
    }
  }, [callState]);

  // Attach remote audio stream for voice-only calls
  useEffect(() => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    if (isVoiceActive && remoteStream) {
      audioEl.srcObject = remoteStream;
      void audioEl.play().catch(() => {});
    } else {
      audioEl.srcObject = null;
    }
  }, [isVoiceActive, remoteStream]);

  // Attach remote video+audio stream for video calls (re-attaches cleanly across minimize/expand)
  useEffect(() => {
    const videoEl = remoteVideoRef.current;
    if (!videoEl) return;
    if (isVideoActive && remoteStream) {
      videoEl.srcObject = remoteStream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [isVideoActive, remoteStream, minimized]);

  // Attach local self-preview stream (always muted locally to prevent echo)
  useEffect(() => {
    const videoEl = localVideoRef.current;
    if (!videoEl) return;
    if (isVideoActive && !minimized && localStream) {
      videoEl.srcObject = localStream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [isVideoActive, minimized, localStream]);

  const hasRemoteVideoTrack = Boolean(
    remoteStream && remoteStream.getVideoTracks().length > 0
  );

  return (
    <>
      {/* Hidden Remote Audio Element for Voice-Only Calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      {/* Camera / Microphone / Connection Error Alert */}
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

      {/* Floating Incoming Call Ringing Banner (Clearly shows Video vs Voice) */}
      {callState === "incoming" && (
        <div
          role="alertdialog"
          aria-label={
            callType === "video" ? "مكالمة فيديو واردة" : "مكالمة صوتية واردة"
          }
          className="cyber-card animate-fade-in-up fixed top-3 inset-x-3 z-50 mx-auto max-w-md rounded-2xl border-2 border-[var(--th-p1)] p-3.5 shadow-2xl glow-pink"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--th-p1)] text-[var(--th-p1-on)] animate-pulse glow-pink">
                {callType === "video" ? (
                  <Video className="h-5 w-5" />
                ) : (
                  <PhoneIncoming className="h-5 w-5" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-black text-[var(--th-p1-text)]">
                  {callType === "video"
                    ? "مكالمة فيديو واردة 📹"
                    : "مكالمة صوتية واردة 📞"}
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
                ) : callType === "video" ? (
                  <Video className="h-4 w-4" />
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

      {/* Active Voice-Only Call Bar */}
      {isVoiceActive && (
        <div className="cyber-card animate-fade-in-up flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border-2 border-[var(--th-p2)] px-3.5 py-2.5 glow-cyan">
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
                  <span className="rounded bg-rose-500/20 px-1.5 text-[10px] font-black text-rose-500">
                    المايك مكتوم
                  </span>
                )}
              </div>
            </div>
          </div>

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

      {/* Floating Minimizable Video Call Card (PiP) — positioned at bottom-right so Chat (bottom-left) & Questions stay unobstructed */}
      {isVideoActive && (
        <aside
          aria-label="نافذة مكالمة الفيديو المباشرة"
          className={`cyber-card animate-fade-in-up fixed right-3 bottom-4 z-40 overflow-hidden border-2 border-[var(--th-p1)] shadow-2xl transition-all duration-200 glow-pink ${
            minimized
              ? "w-[146px] rounded-2xl"
              : "w-[min(272px,calc(100vw-6.5rem))] sm:w-[300px] rounded-3xl"
          }`}
        >
          {/* Main Partner Video Canvas */}
          <div
            className={`relative w-full overflow-hidden bg-black/90 ${
              minimized ? "h-[112px]" : "aspect-[4/3]"
            }`}
          >
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={`h-full w-full object-cover ${
                hasRemoteVideoTrack ? "opacity-100" : "opacity-0"
              }`}
            />

            {/* Waiting / Connecting Placeholder until Remote Video Track Arrives */}
            {!hasRemoteVideoTrack && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-black/60 to-black/90 px-3 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--th-p2)]" />
                <p className="text-[11px] font-black text-white">
                  {callState === "calling"
                    ? `جاري الاتصال بـ ${partnerName}...`
                    : "جاري الربط بالفيديو..."}
                </p>
              </div>
            )}

            {/* Top-Right Status & Live Duration Pill */}
            <div className="absolute top-2 right-2 inline-flex items-center gap-1.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-black text-white backdrop-blur-xs">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  callState === "connected"
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-amber-400 animate-ping"
                }`}
              />
              {callState === "connected" ? (
                <span dir="ltr" className="cyber-num">
                  {formatDuration(durationSec)}
                </span>
              ) : (
                <span>فيديو</span>
              )}
            </div>

            {/* Minimized Quick Expand Button */}
            {minimized && (
              <div className="absolute right-1.5 bottom-1.5 left-1.5 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => setMinimized(false)}
                  aria-label="تكبير نافذة الفيديو"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-black/70 text-white backdrop-blur-xs transition hover:bg-black/90 active:scale-90"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onHangUp}
                  aria-label="إنهاء المكالمة"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-rose-600 text-white transition hover:bg-rose-500 active:scale-90"
                >
                  <PhoneOff className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Self Picture-in-Picture (PiP) Mirrored Thumbnail (Expanded Only) */}
            {!minimized && (
              <div className="absolute top-2 left-2 h-[78px] w-[60px] overflow-hidden rounded-xl border-2 border-white/60 bg-black/85 shadow-lg">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${
                    facingMode === "user" ? "scale-x-[-1]" : ""
                  } ${isCameraOff ? "opacity-0" : "opacity-100"}`}
                />
                {isCameraOff && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 text-white/80">
                    <VideoOff className="h-4 w-4" />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Full Video Call Controls Strip (Expanded Only) */}
          {!minimized && (
            <div className="flex items-center justify-between gap-1 bg-[var(--th-surface)] px-2.5 py-2">
              <button
                type="button"
                onClick={onToggleMute}
                title={isMuted ? "تشغيل المايك" : "كتم المايك"}
                aria-label={isMuted ? "تشغيل المايك" : "كتم المايك"}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-90 ${
                  isMuted
                    ? "border-amber-500 bg-amber-500/20 text-amber-500"
                    : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text)]"
                }`}
              >
                {isMuted ? (
                  <MicOff className="h-4 w-4" />
                ) : (
                  <Mic className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleCamera}
                title={isCameraOff ? "تشغيل الكاميرا" : "إيقاف الكاميرا"}
                aria-label={isCameraOff ? "تشغيل الكاميرا" : "إيقاف الكاميرا"}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition active:scale-90 ${
                  isCameraOff
                    ? "border-amber-500 bg-amber-500/20 text-amber-500"
                    : "border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text)]"
                }`}
              >
                {isCameraOff ? (
                  <VideoOff className="h-4 w-4" />
                ) : (
                  <Video className="h-4 w-4" />
                )}
              </button>

              <button
                type="button"
                disabled={switchingCamera || isCameraOff}
                onClick={onSwitchCamera}
                title="تبديل الكاميرا (أمامية / خلفية)"
                aria-label="تبديل الكاميرا"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text)] transition active:scale-90 disabled:opacity-45"
              >
                <SwitchCamera
                  className={`h-4 w-4 ${switchingCamera ? "animate-spin" : ""}`}
                />
              </button>

              <button
                type="button"
                onClick={() => setMinimized(true)}
                title="تصغير النافذة"
                aria-label="تصغير نافذة الفيديو"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text)] transition active:scale-90"
              >
                <Minimize2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={onHangUp}
                title="إنهاء المكالمة"
                aria-label="إنهاء المكالمة"
                className="inline-flex h-9 w-10 items-center justify-center rounded-xl bg-rose-600 text-white shadow-sm transition hover:bg-rose-500 active:scale-90"
              >
                <PhoneOff className="h-4 w-4" />
              </button>
            </div>
          )}
        </aside>
      )}
    </>
  );
}
