"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  GripHorizontal,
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

interface CardPosition {
  x: number;
  y: number;
}

const POSITION_STORAGE_KEY = "asyilat_wizaria_video_pos";
const EDGE_MARGIN = 12;
const SNAP_THRESHOLD = 36;

function formatDuration(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function clampToViewport(
  x: number,
  y: number,
  width: number,
  height: number
): CardPosition {
  if (typeof window === "undefined") return { x: EDGE_MARGIN, y: EDGE_MARGIN };
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - height - EDGE_MARGIN);
  return {
    x: Math.min(Math.max(x, EDGE_MARGIN), maxX),
    y: Math.min(Math.max(y, EDGE_MARGIN), maxY),
  };
}

function snapNearEdges(
  x: number,
  y: number,
  width: number,
  height: number
): CardPosition {
  const clamped = clampToViewport(x, y, width, height);
  if (typeof window === "undefined") return clamped;

  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN);
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - height - EDGE_MARGIN);

  let nextX = clamped.x;
  let nextY = clamped.y;

  if (Math.abs(nextX - EDGE_MARGIN) <= SNAP_THRESHOLD) {
    nextX = EDGE_MARGIN;
  } else if (Math.abs(nextX - maxX) <= SNAP_THRESHOLD) {
    nextX = maxX;
  }

  if (Math.abs(nextY - EDGE_MARGIN) <= SNAP_THRESHOLD) {
    nextY = EDGE_MARGIN;
  } else if (Math.abs(nextY - maxY) <= SNAP_THRESHOLD) {
    nextY = maxY;
  }

  return { x: Math.round(nextX), y: Math.round(nextY) };
}

function loadSavedPosition(): CardPosition | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(POSITION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CardPosition>;
    if (
      typeof parsed.x === "number" &&
      typeof parsed.y === "number" &&
      Number.isFinite(parsed.x) &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y };
    }
    return null;
  } catch {
    return null;
  }
}

function savePosition(pos: CardPosition): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(pos));
  } catch {
    // Ignore storage errors
  }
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
  const [position, setPosition] = useState<CardPosition | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const cardRef = useRef<HTMLElement | null>(null);
  const positionInitializedRef = useRef(false);

  const dragStateRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
    width: number;
    height: number;
  } | null>(null);

  const isActiveCall =
    callState === "calling" ||
    callState === "connecting" ||
    callState === "connected";
  const isVideoActive = isActiveCall && callType === "video";
  const isVoiceActive = isActiveCall && callType === "voice";

  // Reset minimized & init flag when call ends
  useEffect(() => {
    if (callState === "idle") {
      setMinimized(false);
      positionInitializedRef.current = false;
    }
  }, [callState]);

  // Initialize floating video card position from localStorage (or clean bottom-right default)
  const syncPositionIntoBounds = useCallback(
    (preferSaved = false) => {
      if (typeof window === "undefined") return;
      const el = cardRef.current;
      const width = el?.offsetWidth || (minimized ? 148 : 272);
      const height = el?.offsetHeight || (minimized ? 136 : 265);

      setPosition((prev) => {
        if (preferSaved || !prev) {
          const saved = loadSavedPosition();
          if (saved) {
            return clampToViewport(saved.x, saved.y, width, height);
          }
          // Default: bottom-right with safe 12px edge margin
          return clampToViewport(
            window.innerWidth - width - EDGE_MARGIN,
            window.innerHeight - height - EDGE_MARGIN - 4,
            width,
            height
          );
        }
        return clampToViewport(prev.x, prev.y, width, height);
      });
    },
    [minimized]
  );

  useEffect(() => {
    if (!isVideoActive) return;
    const shouldLoadSaved = !positionInitializedRef.current;
    positionInitializedRef.current = true;
    const raf = window.requestAnimationFrame(() => {
      syncPositionIntoBounds(shouldLoadSaved);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isVideoActive, minimized, syncPositionIntoBounds]);

  // Keep inside viewport on window resize / mobile orientation change
  useEffect(() => {
    if (!isVideoActive) return;
    const onResize = () => syncPositionIntoBounds(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isVideoActive, syncPositionIntoBounds]);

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

  // Attach remote video+audio stream for video calls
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

  // Attach local self-preview stream (muted locally)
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

  /* ---------- Pointer Events Dragging (Touch + Mouse) ---------- */
  function handleDragPointerDown(e: React.PointerEvent<HTMLElement>) {
    // Never start drag when interacting with internal control buttons
    if ((e.target as HTMLElement | null)?.closest("button")) {
      return;
    }
    const card = cardRef.current;
    if (!card) return;

    const rect = card.getBoundingClientRect();
    dragStateRef.current = {
      pointerId: e.pointerId,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      width: rect.width,
      height: rect.height,
    };

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Fallback if pointer capture isn't supported
    }
    setIsDragging(true);
  }

  function handleDragPointerMove(e: React.PointerEvent<HTMLElement>) {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const rawX = e.clientX - drag.offsetX;
    const rawY = e.clientY - drag.offsetY;
    const nextPos = clampToViewport(rawX, rawY, drag.width, drag.height);
    setPosition(nextPos);
  }

  function handleDragPointerEnd(e: React.PointerEvent<HTMLElement>) {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    const rawX = e.clientX - drag.offsetX;
    const rawY = e.clientY - drag.offsetY;
    const snapped = snapNearEdges(rawX, rawY, drag.width, drag.height);

    dragStateRef.current = null;
    setIsDragging(false);
    setPosition(snapped);
    savePosition(snapped);
  }

  function stopButtonPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    e.stopPropagation();
  }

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

      {/* Floating Incoming Call Ringing Banner */}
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

      {/* Draggable Floating Video Call Card (Touch + Mouse Pointer Events, Viewport Bounds & Snap) */}
      {isVideoActive && (
        <aside
          ref={cardRef}
          aria-label="نافذة مكالمة الفيديو العائمة القابلة للسحب"
          style={
            position
              ? {
                  left: `${position.x}px`,
                  top: `${position.y}px`,
                  right: "auto",
                  bottom: "auto",
                }
              : {
                  right: `${EDGE_MARGIN}px`,
                  bottom: `${EDGE_MARGIN + 4}px`,
                }
          }
          className={`cyber-card fixed z-40 overflow-hidden border-2 border-[var(--th-p1)] shadow-2xl glow-pink ${
            isDragging
              ? "transition-none scale-[1.02]"
              : "transition-[left,top,width] duration-200 ease-out"
          } ${
            minimized
              ? "w-[148px] rounded-2xl"
              : "w-[min(272px,calc(100vw-2rem))] sm:w-[300px] rounded-3xl"
          }`}
        >
          {/* Dedicated Top Drag Handle Bar (touch-none prevents page scroll while dragging) */}
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={handleDragPointerEnd}
            onPointerCancel={handleDragPointerEnd}
            className="touch-none select-none flex cursor-grab items-center justify-between gap-2 border-b border-[var(--th-border-subtle)] bg-[var(--th-surface)] px-2.5 py-1.5 active:cursor-grabbing"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <GripHorizontal className="h-4 w-4 shrink-0 text-[var(--th-p1-text)]" />
              <span className="truncate text-[10px] font-black text-[var(--th-text-secondary)]">
                {minimized ? partnerName : `فيديو • ${partnerName}`}
              </span>
            </div>

            <div className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-2 py-0.5 text-[10px] font-black text-[var(--th-text)]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  callState === "connected"
                    ? "bg-emerald-500 animate-pulse"
                    : "bg-amber-400 animate-ping"
                }`}
              />
              {callState === "connected" ? (
                <span dir="ltr" className="cyber-num text-[var(--th-accent-text)]">
                  {formatDuration(durationSec)}
                </span>
              ) : (
                <span>ربط</span>
              )}
            </div>
          </div>

          {/* Main Partner Video Canvas (Also Draggable via touch-none) */}
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={handleDragPointerEnd}
            onPointerCancel={handleDragPointerEnd}
            className={`touch-none select-none relative w-full cursor-grab overflow-hidden bg-black/90 active:cursor-grabbing ${
              minimized ? "h-[106px]" : "aspect-[4/3]"
            }`}
          >
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={`pointer-events-none h-full w-full object-cover ${
                hasRemoteVideoTrack ? "opacity-100" : "opacity-0"
              }`}
            />

            {/* Waiting / Connecting Placeholder */}
            {!hasRemoteVideoTrack && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-black/60 to-black/90 px-3 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-[var(--th-p2)]" />
                <p className="text-[11px] font-black text-white">
                  {callState === "calling"
                    ? `جاري الاتصال بـ ${partnerName}...`
                    : "جاري الربط بالفيديو..."}
                </p>
              </div>
            )}

            {/* Minimized Quick Expand + HangUp Buttons */}
            {minimized && (
              <div className="absolute right-1.5 bottom-1.5 left-1.5 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onPointerDown={stopButtonPointerDown}
                  onClick={() => setMinimized(false)}
                  aria-label="تكبير نافذة الفيديو"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-black/75 text-white backdrop-blur-xs transition hover:bg-black/95 active:scale-90"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onPointerDown={stopButtonPointerDown}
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
              <div className="pointer-events-none absolute top-2 left-2 h-[78px] w-[60px] overflow-hidden rounded-xl border-2 border-white/60 bg-black/85 shadow-lg">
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

          {/* Full Video Call Controls Strip (Expanded Only — buttons stop drag propagation) */}
          {!minimized && (
            <div className="flex items-center justify-between gap-1 bg-[var(--th-surface)] px-2.5 py-2">
              <button
                type="button"
                onPointerDown={stopButtonPointerDown}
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
                onPointerDown={stopButtonPointerDown}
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
                onPointerDown={stopButtonPointerDown}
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
                onPointerDown={stopButtonPointerDown}
                onClick={() => setMinimized(true)}
                title="تصغير النافذة"
                aria-label="تصغير نافذة الفيديو"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text)] transition active:scale-90"
              >
                <Minimize2 className="h-4 w-4" />
              </button>

              <button
                type="button"
                onPointerDown={stopButtonPointerDown}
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
