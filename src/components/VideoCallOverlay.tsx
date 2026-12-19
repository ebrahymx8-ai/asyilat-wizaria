"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  User,
  Users,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import type {
  FacingMode,
  RemoteCallPeer,
  UiCallState,
} from "@/hooks/useMediaCall";
import type { CallType } from "@/lib/types";

interface VideoCallOverlayProps {
  callState: UiCallState;
  callType: CallType;
  isGroupCall?: boolean;
  incomingCallerName: string;
  partnerName: string;
  myName?: string;
  isMuted: boolean;
  isCameraOff: boolean;
  facingMode: FacingMode;
  switchingCamera: boolean;
  durationSec: number;
  error: string | null;
  busy: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  remotePeers?: RemoteCallPeer[];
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

/** Dedicated hidden <audio> element per remote peer so 3+ participants all play audio independently */
function PeerAudioPlayer({ stream }: { stream: MediaStream | null }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (stream) {
      el.srcObject = stream;
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [stream]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

/** Dedicated <video> tile per remote peer (plays both video and audio cleanly) */
function PeerVideoTile({
  peer,
  muted = false,
  compact = false,
}: {
  peer: RemoteCallPeer;
  muted?: boolean;
  compact?: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hasVideoTrack = Boolean(
    peer.stream && peer.stream.getVideoTracks().length > 0
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (peer.stream) {
      el.srcObject = peer.stream;
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [peer.stream]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl bg-black/90">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={muted}
        className={`pointer-events-none h-full w-full object-cover ${
          hasVideoTrack ? "opacity-100" : "opacity-0"
        }`}
      />

      {!hasVideoTrack && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-b from-black/55 to-black/90 px-2 text-center">
          {peer.connectionState === "connected" ? (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white">
              <User className="h-4 w-4" />
            </div>
          ) : (
            <Loader2 className="h-5 w-5 animate-spin text-[var(--th-p2)]" />
          )}
          <span className="max-w-full truncate text-[10px] font-black text-white">
            {peer.name}
          </span>
        </div>
      )}

      {/* Participant Name + Live Dot Pill */}
      {!compact && (
        <div className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex max-w-[90%] items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-black text-white backdrop-blur-xs">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              peer.connectionState === "connected"
                ? "bg-emerald-400"
                : "bg-amber-400 animate-pulse"
            }`}
          />
          <span className="truncate">{peer.name}</span>
        </div>
      )}
    </div>
  );
}

export function VideoCallOverlay({
  callState,
  callType,
  isGroupCall = false,
  incomingCallerName,
  partnerName,
  myName = "أنت",
  isMuted,
  isCameraOff,
  facingMode,
  switchingCamera,
  durationSec,
  error,
  busy,
  localStream,
  remoteStream,
  remotePeers,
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

  // Normalize remote peers list so both Couples (single stream) & Group Mesh (N peers) work seamlessly
  const effectivePeers: RemoteCallPeer[] = useMemo(() => {
    if (remotePeers && remotePeers.length > 0) {
      return remotePeers;
    }
    if (!isGroupCall && remoteStream) {
      return [
        {
          peerId: "partner",
          name: partnerName,
          stream: remoteStream,
          connectionState: callState === "connected" ? "connected" : "connecting",
        },
      ];
    }
    return [];
  }, [remotePeers, isGroupCall, remoteStream, partnerName, callState]);

  const isActiveCall =
    callState === "calling" ||
    callState === "connecting" ||
    callState === "connected";
  const isVideoActive = isActiveCall && callType === "video";
  const isVoiceActive = isActiveCall && callType === "voice";
  const isMultiPeerGrid = effectivePeers.length >= 2;
  const totalInCall = 1 + effectivePeers.length;

  // Use dedicated hidden <audio> players for ALL remote peers when in Voice mode OR when Video is minimized
  // (When Video is expanded, each <PeerVideoTile /> plays its peer's unmuted audio+video directly without echo)
  const useDedicatedAudioPlayers = isVoiceActive || (isVideoActive && minimized);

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
      const fallbackWidth = minimized ? 156 : isMultiPeerGrid ? 320 : 272;
      const fallbackHeight = minimized ? 140 : isMultiPeerGrid ? 310 : 265;
      const width = el?.offsetWidth || fallbackWidth;
      const height = el?.offsetHeight || fallbackHeight;

      setPosition((prev) => {
        if (preferSaved || !prev) {
          const saved = loadSavedPosition();
          if (saved) {
            return clampToViewport(saved.x, saved.y, width, height);
          }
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
    [minimized, isMultiPeerGrid]
  );

  useEffect(() => {
    if (!isVideoActive) return;
    const shouldLoadSaved = !positionInitializedRef.current;
    positionInitializedRef.current = true;
    const raf = window.requestAnimationFrame(() => {
      syncPositionIntoBounds(shouldLoadSaved);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isVideoActive, minimized, isMultiPeerGrid, effectivePeers.length, syncPositionIntoBounds]);

  // Keep inside viewport on window resize / mobile orientation change
  useEffect(() => {
    if (!isVideoActive) return;
    const onResize = () => syncPositionIntoBounds(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [isVideoActive, syncPositionIntoBounds]);

  // Attach local self-preview stream (always muted locally)
  useEffect(() => {
    const videoEl = localVideoRef.current;
    if (!videoEl) return;
    if (isVideoActive && !minimized && localStream) {
      videoEl.srcObject = localStream;
      void videoEl.play().catch(() => {});
    } else {
      videoEl.srcObject = null;
    }
  }, [isVideoActive, minimized, localStream, isMultiPeerGrid]);

  /* ---------- Pointer Events Dragging (Touch + Mouse) ---------- */
  function handleDragPointerDown(e: React.PointerEvent<HTMLElement>) {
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

  const singleRemotePeer = effectivePeers[0] ?? null;

  const headerTitle = isGroupCall
    ? effectivePeers.length === 0
      ? "مكالمة جماعية (بانتظار مشاركين)"
      : `فيديو جماعي (${totalInCall} مشاركين)`
    : minimized
    ? partnerName
    : `فيديو • ${partnerName}`;

  return (
    <>
      {/* Dedicated Per-Peer Hidden Audio Elements (Voice Calls & Minimized Video Calls) */}
      {useDedicatedAudioPlayers &&
        effectivePeers.map((peer) => (
          <PeerAudioPlayer key={peer.peerId} stream={peer.stream} />
        ))}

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
                  {isGroupCall
                    ? callType === "video"
                      ? "مكالمة فيديو جماعية 📹"
                      : "مكالمة صوتية جماعية 📞"
                    : callType === "video"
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
                <span>{isGroupCall ? "انضمام" : "قبول"}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={onReject}
                className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-rose-500 active:scale-95 disabled:opacity-60"
              >
                <PhoneOff className="h-4 w-4" />
                <span>{isGroupCall ? "تجاهل" : "رفض"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Active Voice-Only Call Bar (with Multi-Peer Participant Grid in Group Mode) */}
      {isVoiceActive && (
        <div className="cyber-card animate-fade-in-up space-y-2.5 rounded-2xl border-2 border-[var(--th-p2)] px-3.5 py-2.5 glow-cyan">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <span
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  callState === "connected"
                    ? "bg-emerald-500/20 text-emerald-500"
                    : "bg-[var(--th-p2-soft)] text-[var(--th-p2-text)] animate-pulse"
                }`}
              >
                {callState === "connected" ? (
                  isGroupCall ? (
                    <Users className="h-4 w-4" />
                  ) : (
                    <Phone className="h-4 w-4" />
                  )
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
                    {isGroupCall
                      ? effectivePeers.length === 0
                        ? "بانتظار انضمام مشاركين..."
                        : callState === "connected"
                        ? `مكالمة جماعية (${totalInCall} مشاركين)`
                        : "جاري ربط المشاركين صوتياً..."
                      : callState === "calling"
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
                    <span>
                      {isGroupCall
                        ? "مكالمة صوتية جماعية Mesh"
                        : "مكالمة صوتية مباشرة"}
                    </span>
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
                <span>{isGroupCall ? "مغادرة" : "إنهاء"}</span>
              </button>
            </div>
          </div>

          {/* Group Voice Participants Grid */}
          {isGroupCall && (
            <div className="flex flex-wrap gap-1.5 border-t border-[var(--th-border-subtle)] pt-2">
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-2.5 py-1 text-[11px] font-black text-[var(--th-p1-text)]">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isMuted ? "bg-rose-500" : "bg-emerald-500 animate-pulse"
                  }`}
                />
                <span>{myName} (أنت)</span>
                {isMuted && <MicOff className="h-3 w-3 text-rose-500" />}
              </div>

              {effectivePeers.map((peer) => {
                const isConnected = peer.connectionState === "connected";
                return (
                  <div
                    key={peer.peerId}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] px-2.5 py-1 text-[11px] font-black text-[var(--th-text)]"
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isConnected
                          ? "bg-emerald-500"
                          : "bg-amber-400 animate-pulse"
                      }`}
                    />
                    <span>{peer.name}</span>
                    {!isConnected && (
                      <span className="text-[10px] font-bold text-[var(--th-text-muted)]">
                        (يربط...)
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Draggable Floating Video Call Card (Single PiP OR Multi-Peer Group Grid) */}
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
              ? "w-[156px] rounded-2xl"
              : isMultiPeerGrid
              ? "w-[min(324px,calc(100vw-1.5rem))] sm:w-[360px] rounded-3xl"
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
                {headerTitle}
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

          {/* Main Video Canvas (Draggable via touch-none) */}
          <div
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={handleDragPointerEnd}
            onPointerCancel={handleDragPointerEnd}
            className={`touch-none select-none relative w-full cursor-grab overflow-hidden bg-black/90 active:cursor-grabbing ${
              minimized
                ? "h-[108px]"
                : isMultiPeerGrid
                ? "max-h-[300px] overflow-y-auto p-1.5"
                : "aspect-[4/3]"
            }`}
          >
            {/* Minimized View: Compact Preview + Participant Count Badge (Audio handled by PeerAudioPlayer above) */}
            {minimized ? (
              <>
                {singleRemotePeer ? (
                  <PeerVideoTile peer={singleRemotePeer} muted compact />
                ) : (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-b from-black/60 to-black/90 px-2 text-center">
                    <Loader2 className="h-5 w-5 animate-spin text-[var(--th-p2)]" />
                    <span className="text-[10px] font-black text-white">
                      {isGroupCall ? "بانتظار مشاركين..." : "جاري الربط..."}
                    </span>
                  </div>
                )}

                {isGroupCall && effectivePeers.length > 0 && (
                  <span className="pointer-events-none absolute top-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-0.5 text-[10px] font-black text-white">
                    <Users className="h-3 w-3 text-[var(--th-p2)]" />
                    <span>{totalInCall}</span>
                  </span>
                )}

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
              </>
            ) : isMultiPeerGrid ? (
              /* Multi-Peer Group Video Grid (3+ Participants: 2-Column Responsive Grid) */
              <div className="grid grid-cols-2 gap-1.5">
                {effectivePeers.map((peer) => (
                  <div key={peer.peerId} className="aspect-[4/3] w-full">
                    <PeerVideoTile peer={peer} />
                  </div>
                ))}

                {/* Self Mirrored Tile Inside the Grid */}
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-white/25 bg-black/85">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`pointer-events-none h-full w-full object-cover ${
                      facingMode === "user" ? "scale-x-[-1]" : ""
                    } ${isCameraOff ? "opacity-0" : "opacity-100"}`}
                  />
                  {isCameraOff && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/85 text-white/80">
                      <VideoOff className="h-4 w-4" />
                      <span className="text-[10px] font-bold">الكاميرا مغلقة</span>
                    </div>
                  )}
                  <div className="pointer-events-none absolute right-1.5 bottom-1.5 inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-black text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--th-p1)]" />
                    <span>{myName} (أنت)</span>
                  </div>
                </div>
              </div>
            ) : (
              /* Single Remote Peer (or Waiting for First Peer): Full Frame + Self PiP Thumbnail */
              <>
                {singleRemotePeer ? (
                  <PeerVideoTile peer={singleRemotePeer} />
                ) : (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-gradient-to-b from-black/60 to-black/90 px-3 text-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--th-p2)]" />
                    <p className="text-[11px] font-black text-white">
                      {isGroupCall
                        ? "بانتظار انضمام مشاركين للفيديو..."
                        : callState === "calling"
                        ? `جاري الاتصال بـ ${partnerName}...`
                        : "جاري الربط بالفيديو..."}
                    </p>
                  </div>
                )}

                {/* Self Picture-in-Picture (PiP) Mirrored Thumbnail */}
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
              </>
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
                title={isGroupCall ? "مغادرة المكالمة" : "إنهاء المكالمة"}
                aria-label={isGroupCall ? "مغادرة المكالمة" : "إنهاء المكالمة"}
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
