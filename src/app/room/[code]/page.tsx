"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Award,
  BellRing,
  Crown,
  LayoutGrid,
  Loader2,
  LogOut,
  RotateCcw,
  SkipForward,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { CyberLogo } from "@/components/CyberLogo";
import { RoomHeader } from "@/components/RoomHeader";
import { WaitingRoom } from "@/components/WaitingRoom";
import { GameMenu } from "@/components/GameMenu";
import { RoomChat } from "@/components/RoomChat";
import { SessionSummaryModal } from "@/components/SessionSummaryModal";
import { VideoCallOverlay } from "@/components/VideoCallOverlay";
import { useSection } from "@/components/SectionProvider";
import { useMediaCall } from "@/hooks/useMediaCall";
import { XoGame } from "@/components/games/XoGame";
import { WhoIsMoreGame } from "@/components/games/WhoIsMoreGame";
import { WouldYouRatherGame } from "@/components/games/WouldYouRatherGame";
import { TruthDareGame } from "@/components/games/TruthDareGame";
import { MemoryGame } from "@/components/games/MemoryGame";
import { MindMeldGame } from "@/components/games/MindMeldGame";
import { CategoriesGame } from "@/components/games/CategoriesGame";
import { BaraSalfaGame } from "@/components/games/BaraSalfaGame";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  clearRoomSession,
  joinRoom,
  kickPlayerFromRoom,
  leaveRoomGracefully,
  loadRoomSession,
  reconcileActiveGameOnPlayerLeave,
  resetCurrentRound,
  resyncRoomSnapshot,
  returnToMenu,
  selectGameMode,
  sendPlayerHeartbeat,
  sendPresenceKeepaliveBeacon,
  setRoomSummaryOpen,
  skipCurrentQuestionAsHost,
  subscribeToPlayers,
  subscribeToRoom,
  toggleRoomSpicyMode,
  updatePlayerPresence,
  updateRoomSection,
} from "@/lib/gameService";
import {
  loadAlertsMuted,
  playPresenceAlertTone,
  saveAlertsMuted,
} from "@/lib/soundAlerts";
import { resolveRoomSection, type SectionId } from "@/lib/sections";
import type {
  GameMode,
  PlayerDoc,
  PlayerKey,
  PlayerPresenceState,
  RoomDoc,
  RoomPlayersState,
  RoomSession,
} from "@/lib/types";

interface PresenceToastItem {
  id: string;
  kind: "away" | "left" | "returned";
  message: string;
}

const PRESENCE_GRACE_MS = 2_100;

const SKIPPABLE_MODES: GameMode[] = [
  "who_is_more",
  "would_you_rather",
  "truth_dare",
  "mind_meld",
  "categories",
  "bara_salfa",
];

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { setSection } = useSection();
  const roomCode = typeof params?.code === "string" ? params.code.trim() : "";

  const [session, setSession] = useState<RoomSession | null>(null);
  const [sessionChecked, setSessionChecked] = useState(false);

  const [room, setRoom] = useState<RoomDoc | null>(null);
  const [roomNotFound, setRoomNotFound] = useState(false);
  const [players, setPlayers] = useState<RoomPlayersState>({
    list: [],
    p1: null,
    p2: null,
    byId: {},
  });

  const [listenerVersion, setListenerVersion] = useState(0);
  const [localSummaryOpen, setLocalSummaryOpen] = useState(false);
  const [kickTarget, setKickTarget] = useState<{
    id: PlayerKey;
    name: string;
  } | null>(null);
  const [kickBusy, setKickBusy] = useState(false);
  const [alertsMuted, setAlertsMuted] = useState(false);
  const [presenceToasts, setPresenceToasts] = useState<PresenceToastItem[]>([]);
  const kickedHandledRef = React.useRef(false);
  const seenSelfInPlayersRef = React.useRef(false);
  const alertsMutedRef = React.useRef(false);
  const presenceInitializedRef = React.useRef(false);
  const prevPresenceMapRef = React.useRef<Record<string, PlayerPresenceState>>(
    {}
  );
  const latestPlayersByIdRef = React.useRef<Record<string, PlayerDoc>>({});
  const pendingGraceTimersRef = React.useRef<Record<string, number>>({});
  const alertedDepartedRef = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    const savedMuted = loadAlertsMuted();
    setAlertsMuted(savedMuted);
    alertsMutedRef.current = savedMuted;
  }, []);

  function handleToggleAlertsMute() {
    setAlertsMuted((prev) => {
      const next = !prev;
      alertsMutedRef.current = next;
      saveAlertsMuted(next);
      return next;
    });
  }

  const pushPresenceToast = React.useCallback(
    (kind: PresenceToastItem["kind"], message: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setPresenceToasts((prev) => [...prev.slice(-2), { id, kind, message }]);
      playPresenceAlertTone(kind, alertsMutedRef.current);

      window.setTimeout(() => {
        setPresenceToasts((prev) => prev.filter((item) => item.id !== id));
      }, 5500);
    },
    []
  );
  const [guestJoinName, setGuestJoinName] = useState("");
  const [joining, setJoining] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [sectionBusy, setSectionBusy] = useState(false);
  const [spicyBusy, setSpicyBusy] = useState(false);
  const [resyncing, setResyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const voiceMyRole = session?.role ?? "guest";
  const voiceMyPeerId = session?.playerKey ?? "p2";
  const voiceMyName =
    (session?.playerKey && players.byId[session.playerKey]?.name) ||
    (session?.playerKey === "p1"
      ? players.p1?.name || room?.hostName || session.name
      : session?.name || players.p2?.name || "الضيف");
  const roomSectionForCall: SectionId = room
    ? resolveRoomSection(room)
    : "couples";

  const mediaCall = useMediaCall({
    roomCode,
    section: roomSectionForCall,
    myPeerId: voiceMyPeerId,
    myRole: voiceMyRole,
    myName: voiceMyName,
    enabled: Boolean(session && room),
  });

  useEffect(() => {
    if (!roomCode) return;
    const saved = loadRoomSession(roomCode);
    setSession(saved);
    setSessionChecked(true);
  }, [roomCode]);

  // Realtime Firestore listeners
  useEffect(() => {
    if (!roomCode || !isFirebaseConfigured) return;

    const unsubRoom = subscribeToRoom(
      roomCode,
      (roomData) => {
        if (!roomData) {
          setRoom(null);
          setRoomNotFound(true);
          return;
        }
        setRoomNotFound(false);
        setRoom(roomData);
      },
      (err) => {
        setError(err.message || "تعذر الاتصال بقاعدة البيانات.");
      }
    );

    const unsubPlayers = subscribeToPlayers(
      roomCode,
      (playersData) => {
        setPlayers(playersData);
      },
      (err) => {
        setError(err.message || "تعذر تحميل بيانات اللاعبين.");
      }
    );

    return () => {
      unsubRoom();
      unsubPlayers();
    };
  }, [roomCode, listenerVersion]);

  // Periodic Presence Heartbeat + Immediate visibilitychange / pagehide / beforeunload Tracking
  useEffect(() => {
    if (!roomCode || !session || !isFirebaseConfigured) return;

    const pulseOnline = () => {
      if (kickedHandledRef.current) return;
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      void sendPlayerHeartbeat(roomCode, session.playerKey).catch(() => {
        // Ignore transient offline heartbeat failure
      });
    };

    const handleVisibilityChange = () => {
      if (kickedHandledRef.current) return;
      if (document.visibilityState === "hidden") {
        sendPresenceKeepaliveBeacon(roomCode, session.playerKey, "away");
        void updatePlayerPresence(roomCode, session.playerKey, "away").catch(
          () => {}
        );
      } else if (document.visibilityState === "visible") {
        void updatePlayerPresence(roomCode, session.playerKey, "online").catch(
          () => {}
        );
      }
    };

    const handlePageLeave = () => {
      if (kickedHandledRef.current) return;
      sendPresenceKeepaliveBeacon(roomCode, session.playerKey, "left");
      void updatePlayerPresence(roomCode, session.playerKey, "left").catch(
        () => {}
      );
    };

    pulseOnline();
    const interval = window.setInterval(pulseOnline, 12_000);
    window.addEventListener("online", pulseOnline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageLeave);
    window.addEventListener("beforeunload", handlePageLeave);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", pulseOnline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageLeave);
      window.removeEventListener("beforeunload", handlePageLeave);
    };
  }, [roomCode, session]);

  // Real-time Watcher for Other Players Going Away / Leaving / Returning (>2s Grace Period)
  useEffect(() => {
    latestPlayersByIdRef.current = players.byId;
    if (!session || !room) return;

    const selfKey = session.playerKey;
    const isHostUser = selfKey === "p1";

    // Seed initial presence states on first snapshot without firing false alerts
    if (!presenceInitializedRef.current) {
      if (players.list.length === 0) return;
      const seed: Record<string, PlayerPresenceState> = {};
      players.list.forEach((p) => {
        const pid = p.id ?? "";
        if (!pid) return;
        seed[pid] = p.presence ?? "online";
      });
      prevPresenceMapRef.current = seed;
      presenceInitializedRef.current = true;
      return;
    }

    const nextMap: Record<string, PlayerPresenceState> = {};

    players.list.forEach((player) => {
      const pid = player.id ?? "";
      if (!pid || pid === selfKey) return;

      const cur: PlayerPresenceState = player.presence ?? "online";
      const prev = prevPresenceMapRef.current[pid];
      nextMap[pid] = cur;

      if (cur === "away" && prev !== "away") {
        // Start >2s grace timer before alerting (avoids false alerts from brief switches)
        if (pendingGraceTimersRef.current[pid]) {
          window.clearTimeout(pendingGraceTimersRef.current[pid]);
        }
        pendingGraceTimersRef.current[pid] = window.setTimeout(() => {
          delete pendingGraceTimersRef.current[pid];
          const latest = latestPlayersByIdRef.current[pid];
          if (latest && latest.presence === "away") {
            alertedDepartedRef.current.add(pid);
            pushPresenceToast("away", `خرج ${latest.name} من التطبيق`);
          }
        }, PRESENCE_GRACE_MS);
      } else if (cur === "left" && prev !== "left") {
        if (pendingGraceTimersRef.current[pid]) {
          window.clearTimeout(pendingGraceTimersRef.current[pid]);
        }
        pendingGraceTimersRef.current[pid] = window.setTimeout(() => {
          delete pendingGraceTimersRef.current[pid];
          const latest = latestPlayersByIdRef.current[pid];
          if (latest && latest.presence === "left") {
            alertedDepartedRef.current.add(pid);
            pushPresenceToast("left", `غادر ${latest.name} الغرفة`);
            if (isHostUser) {
              void reconcileActiveGameOnPlayerLeave(roomCode, pid).catch(
                () => {}
              );
            }
          }
        }, PRESENCE_GRACE_MS);
      } else if (cur === "online" && (prev === "away" || prev === "left")) {
        if (pendingGraceTimersRef.current[pid]) {
          window.clearTimeout(pendingGraceTimersRef.current[pid]);
          delete pendingGraceTimersRef.current[pid];
        }
        if (alertedDepartedRef.current.has(pid)) {
          alertedDepartedRef.current.delete(pid);
          pushPresenceToast("returned", `عاد ${player.name} إلى اللعبة`);
        }
      }
    });

    prevPresenceMapRef.current = nextMap;
  }, [players, session, room, roomCode, pushPresenceToast]);

  // Clear pending presence grace timers on unmount
  useEffect(() => {
    const timersRef = pendingGraceTimersRef;
    return () => {
      Object.values(timersRef.current).forEach((t) => window.clearTimeout(t));
      timersRef.current = {};
    };
  }, []);

  // Open Summary Modal automatically when Host broadcasts it
  useEffect(() => {
    if (room?.summaryOpen) {
      setLocalSummaryOpen(true);
    }
  }, [room?.summaryOpen]);

  // Sync room section (visuals + questions) instantaneously to both Host & Guest
  // Legacy rooms without `section` resolve safely to `couples`.
  useEffect(() => {
    if (!room) return;
    const syncedSection = resolveRoomSection(room);
    setSection(syncedSection, true);
  }, [room, setSection]);

  // Real-time Kick Guard: if a non-host player is removed or added to kickedPlayerIds, exit immediately
  useEffect(() => {
    if (!session || !room || session.playerKey === "p1") return;
    if (kickedHandledRef.current) return;

    const presentInPlayers = Boolean(players.byId[session.playerKey]);
    if (presentInPlayers) {
      seenSelfInPlayersRef.current = true;
    }

    const isKickedByList = Boolean(
      Array.isArray(room.kickedPlayerIds) &&
        room.kickedPlayerIds.includes(session.playerKey)
    );
    const isRemovedFromActivePlayers =
      seenSelfInPlayersRef.current && !presentInPlayers;

    if (isKickedByList || isRemovedFromActivePlayers) {
      kickedHandledRef.current = true;
      if (mediaCall.callState !== "idle") {
        void mediaCall.hangUp();
      }
      clearRoomSession(roomCode);
      router.replace("/?kicked=1");
    }
  }, [session, room, players, roomCode, router, mediaCall]);

  async function handleConfirmKickPlayer() {
    if (!session || session.playerKey !== "p1" || !kickTarget || kickBusy) {
      return;
    }
    setKickBusy(true);
    try {
      await kickPlayerFromRoom(roomCode, kickTarget.id);
      setKickTarget(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر طرد اللاعب حالياً."
      );
    } finally {
      setKickBusy(false);
    }
  }

  async function handleDirectGuestJoin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!guestJoinName.trim()) {
      setError("يرجى كتابة اسمك للدخول للغرفة.");
      return;
    }

    setJoining(true);
    try {
      const joinedSession = await joinRoom(roomCode, guestJoinName);
      setSession(joinedSession);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر الدخول للغرفة حالياً."
      );
    } finally {
      setJoining(false);
    }
  }

  async function handleChangeSection(nextSection: SectionId) {
    if (!session || session.playerKey !== "p1" || sectionBusy) return;
    setSection(nextSection, true);
    setSectionBusy(true);
    try {
      await updateRoomSection(roomCode, nextSection);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر تغيير قسم الغرفة حالياً."
      );
    } finally {
      setSectionBusy(false);
    }
  }

  async function handleToggleSpicyMode(enabled: boolean) {
    if (!session || session.playerKey !== "p1" || spicyBusy) return;
    setSpicyBusy(true);
    try {
      await toggleRoomSpicyMode(roomCode, enabled);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذر تغيير مستوى الأسئلة حالياً."
      );
    } finally {
      setSpicyBusy(false);
    }
  }

  async function handleResyncRoom() {
    if (!roomCode || resyncing) return;
    setResyncing(true);
    setError(null);
    try {
      const fresh = await resyncRoomSnapshot(roomCode);
      if (fresh.room) {
        setRoom(fresh.room);
        setRoomNotFound(false);
      }
      setPlayers(fresh.players);
      if (session) {
        await sendPlayerHeartbeat(roomCode, session.playerKey);
      }
      setListenerVersion((v) => v + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر إعادة مزامنة الغرفة حالياً."
      );
    } finally {
      setResyncing(false);
    }
  }

  async function handleSelectGame(mode: Exclude<GameMode, "menu">) {
    if (!session || session.playerKey !== "p1" || actionBusy) return;
    setActionBusy(true);
    try {
      await selectGameMode(roomCode, mode);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReturnToMenu() {
    if (!session || session.playerKey !== "p1" || actionBusy) return;
    setActionBusy(true);
    try {
      await returnToMenu(roomCode);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleResetRound() {
    if (!session || session.playerKey !== "p1" || !room || actionBusy) return;
    setActionBusy(true);
    try {
      await resetCurrentRound(roomCode, room);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleHostSkipQuestion() {
    if (!session || session.playerKey !== "p1" || actionBusy) return;
    setActionBusy(true);
    try {
      await skipCurrentQuestionAsHost(roomCode);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleOpenSummary(broadcastToRoom = false) {
    setLocalSummaryOpen(true);
    if (broadcastToRoom && session?.playerKey === "p1") {
      try {
        await setRoomSummaryOpen(roomCode, true);
      } catch {
        // Local modal already open
      }
    }
  }

  async function handleCloseSummary() {
    setLocalSummaryOpen(false);
    if (session?.playerKey === "p1" && room?.summaryOpen) {
      try {
        await setRoomSummaryOpen(roomCode, false);
      } catch {
        // Ignore
      }
    }
  }

  if (!isFirebaseConfigured) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-10 text-center">
        <div className="cyber-card-yellow w-full rounded-3xl p-6 space-y-4">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--th-accent)]" />
          <h1 className="text-lg font-black text-[var(--th-text)]">
            إعدادات Firebase غير مكتملة
          </h1>
          <p className="text-sm text-[var(--th-text-secondary)]">
            أنشئ ملف <code className="text-[var(--th-p2-text)]">.env.local</code>{" "}
            وأضف مفاتيح مشروع Firebase ثم أعد تشغيل الخادم.
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="w-full rounded-2xl bg-[var(--th-p2)] py-3 text-sm font-black text-[var(--th-p2-on)]"
          >
            العودة للصفحة الرئيسية
          </button>
        </div>
      </main>
    );
  }

  if (roomNotFound) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-10 text-center">
        <div className="cyber-card-pink w-full rounded-3xl p-6 space-y-4">
          <AlertTriangle className="mx-auto h-10 w-10 text-[var(--th-p1)]" />
          <h1 className="text-xl font-black text-[var(--th-text)]">
            الغرفة غير موجودة ({roomCode})
          </h1>
          <p className="text-sm text-[var(--th-text-secondary)]">
            تأكد من صحة رقم الضيف المكوّن من 4 أرقام أو أنشئ غرفة جديدة.
          </p>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p1)] py-3.5 text-sm font-black text-[var(--th-p1-on)] glow-pink"
          >
            <ArrowRight className="h-4 w-4" />
            <span>العودة للرئيسية</span>
          </button>
        </div>
      </main>
    );
  }

  if (!sessionChecked || !room) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-4 py-10 text-center">
        <Loader2 className="h-10 w-10 animate-spin text-[var(--th-p2)]" />
        <p className="mt-3 text-sm font-bold text-[var(--th-text-secondary)]">
          جاري الاتصال بالغرفة{" "}
          <span className="text-[var(--th-accent-text)]">{roomCode}</span>...
        </p>
      </main>
    );
  }

  const activeSection = resolveRoomSection(room);

  if (!session) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
        <div className="mb-6 flex justify-center">
          <CyberLogo variant="compact" sectionOverride={activeSection} />
        </div>

        <section className="cyber-card rounded-3xl p-6 space-y-4 animate-fade-in-up">
          <div className="text-center space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-3 py-1 text-xs font-black text-[var(--th-p2-text)]">
              <UserPlus className="h-3.5 w-3.5" />
              <span>
                {activeSection === "couples"
                  ? "دعوة غرفة ثنائية"
                  : "دعوة غرفة جماعية"}
              </span>
            </span>
            <h1 className="text-xl font-black text-[var(--th-text)]">
              دخول غرفة {room.hostName}
            </h1>
            <p className="text-xs text-[var(--th-text-secondary)]">
              رقم الغرفة:{" "}
              <strong
                dir="ltr"
                className="cyber-num text-sm font-black text-[var(--th-accent-text)]"
              >
                {roomCode}
              </strong>
            </p>
          </div>

          <form onSubmit={handleDirectGuestJoin} className="space-y-4">
            <div>
              <label
                htmlFor="direct-guest-name"
                className="mb-1.5 block text-xs font-bold text-[var(--th-text-secondary)]"
              >
                اكتب اسمك للانضمام كضيف
              </label>
              <input
                id="direct-guest-name"
                type="text"
                maxLength={22}
                value={guestJoinName}
                onChange={(e) => setGuestJoinName(e.target.value)}
                placeholder="اسمك هنا..."
                autoFocus
                className="w-full rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] px-4 py-3.5 text-base font-bold text-[var(--th-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-p2)] focus:outline-none focus:ring-2 focus:ring-[var(--th-p2)]/25"
              />
            </div>

            {error && (
              <p className="rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-3 py-2 text-xs font-bold text-[var(--th-p1-banner-text)]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={joining}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-5 py-4 text-base font-black text-[var(--th-p2-on)] transition active:scale-[0.98] disabled:opacity-60 glow-cyan"
            >
              {joining ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>جاري الدخول...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-5 w-5" />
                  <span>انضم الآن كضيف</span>
                </>
              )}
            </button>
          </form>
        </section>
      </main>
    );
  }

  const isHost = session.playerKey === "p1";
  const hostName = players.p1?.name || room.hostName || "المضيف";
  const guestName = players.p2?.name || "الضيف";
  const myPlayerName =
    players.byId[session.playerKey]?.name ||
    (isHost ? hostName : session.name || guestName);
  const totalPlayers = players.list.length;
  const activePlayersList = players.list.filter((p) => p.presence !== "left");
  const effectiveGamePlayers =
    activePlayersList.length >= 2 ? activePlayersList : players.list;
  const isGroupOnly = activeSection !== "couples" && totalPlayers > 2;
  const isTwoPlayerGameHidden =
    isGroupOnly && (room.mode === "xo" || room.mode === "memory");
  const isWaitingForGuest = room.status === "waiting" || totalPlayers < 2;
  const canHostSkipQuestion =
    SKIPPABLE_MODES.includes(room.mode) && !isTwoPlayerGameHidden;
  const summaryVisible = localSummaryOpen;

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-3.5 px-3.5 py-3 pb-24">
      {/* Sticky Live HUD Header with Adaptive Logo, Voice/Video Call, Section Switcher, Spicy Pack, Presence & Resync */}
      <RoomHeader
        roomCode={roomCode}
        room={room}
        players={players}
        myKey={session.playerKey}
        sectionBusy={sectionBusy}
        spicyBusy={spicyBusy}
        resyncing={resyncing}
        callState={mediaCall.callState}
        callType={mediaCall.callType}
        callBusy={mediaCall.busy}
        canStartCall={!isWaitingForGuest}
        onStartVoiceCall={() => void mediaCall.startCall("voice")}
        onStartVideoCall={() => void mediaCall.startCall("video")}
        onChangeSection={handleChangeSection}
        onToggleSpicy={handleToggleSpicyMode}
        onResync={handleResyncRoom}
        onOpenSummary={() => void handleOpenSummary(false)}
        onRequestKickPlayer={
          isHost
            ? (playerId, playerName) =>
                setKickTarget({ id: playerId, name: playerName })
            : undefined
        }
        alertsMuted={alertsMuted}
        onToggleAlertsMute={handleToggleAlertsMute}
        onExit={() => {
          if (mediaCall.callState !== "idle") {
            void mediaCall.hangUp();
          }
          void leaveRoomGracefully(roomCode, session.playerKey).finally(() => {
            router.push("/");
          });
        }}
      />

      {/* Real-time Presence Alert Toasts (App Switch / Left Room / Returned) */}
      {presenceToasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed top-3 inset-x-3 z-50 mx-auto flex max-w-md flex-col gap-2 pointer-events-none"
        >
          {presenceToasts.map((toast) => {
            const isAway = toast.kind === "away";
            const isLeft = toast.kind === "left";
            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto cyber-card animate-fade-in-up flex items-center justify-between gap-2.5 rounded-2xl border-2 px-3.5 py-2.5 shadow-2xl ${
                  isLeft
                    ? "border-rose-500 bg-[var(--th-surface)]"
                    : isAway
                    ? "border-orange-500 bg-[var(--th-surface)]"
                    : "border-emerald-500 bg-[var(--th-surface)]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                      isLeft
                        ? "bg-rose-500/20 text-rose-500"
                        : isAway
                        ? "bg-orange-500/20 text-orange-500"
                        : "bg-emerald-500/20 text-emerald-500"
                    }`}
                  >
                    {isLeft ? (
                      <LogOut className="h-4 w-4" />
                    ) : isAway ? (
                      <BellRing className="h-4 w-4 animate-pulse" />
                    ) : (
                      <UserCheck className="h-4 w-4" />
                    )}
                  </span>
                  <div className="min-w-0">
                    {isHost && (isAway || isLeft) && (
                      <span
                        className={`inline-block rounded-full px-1.5 py-0.5 text-[9px] font-black ${
                          isLeft
                            ? "bg-rose-500 text-white"
                            : "bg-orange-500 text-white"
                        }`}
                      >
                        تنبيه للمضيف
                      </span>
                    )}
                    <p className="truncate text-xs font-black text-[var(--th-text)]">
                      {toast.message}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={handleToggleAlertsMute}
                    title={alertsMuted ? "تشغيل الصوت" : "كتم الصوت"}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--th-surface-alt)] text-[var(--th-text-muted)] hover:text-[var(--th-text)]"
                  >
                    {alertsMuted ? (
                      <VolumeX className="h-3.5 w-3.5 text-amber-500" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPresenceToasts((prev) =>
                        prev.filter((item) => item.id !== toast.id)
                      )
                    }
                    aria-label="إغلاق الإشعار"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--th-surface-alt)] text-[var(--th-text-muted)] hover:text-[var(--th-text)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Live Voice & Floating PiP/Grid Video Call Overlay + Incoming Ringing Banner */}
      <VideoCallOverlay
        callState={mediaCall.callState}
        callType={mediaCall.callType}
        isGroupCall={mediaCall.isGroupCall}
        incomingCallerName={mediaCall.incomingCallerName}
        partnerName={isHost ? guestName : hostName}
        myName={myPlayerName}
        isMuted={mediaCall.isMuted}
        isCameraOff={mediaCall.isCameraOff}
        facingMode={mediaCall.facingMode}
        switchingCamera={mediaCall.switchingCamera}
        durationSec={mediaCall.durationSec}
        error={mediaCall.error}
        busy={mediaCall.busy}
        localStream={mediaCall.localStream}
        remoteStream={mediaCall.remoteStream}
        remotePeers={mediaCall.remotePeers}
        onAccept={() => void mediaCall.acceptCall()}
        onReject={() => void mediaCall.rejectCall()}
        onHangUp={() => void mediaCall.hangUp()}
        onToggleMute={mediaCall.toggleMute}
        onToggleCamera={mediaCall.toggleCamera}
        onSwitchCamera={() => void mediaCall.switchCamera()}
        onClearError={mediaCall.clearError}
      />

      {error && (
        <div className="rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-4 py-2.5 text-xs font-bold text-[var(--th-p1-banner-text)]">
          {error}
        </div>
      )}

      {/* Host-only In-Game Controls Bar */}
      {!isWaitingForGuest && room.mode !== "menu" && isHost && (
        <div className="cyber-card flex flex-wrap items-center justify-between gap-2 rounded-2xl border-[var(--th-p1-border)] p-2">
          <div className="flex items-center gap-1.5 pr-1 text-[11px] font-bold text-[var(--th-p1-text)]">
            <Crown className="h-3.5 w-3.5" />
            <span>تحكم المضيف</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {canHostSkipQuestion && (
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleHostSkipQuestion}
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-1.5 text-xs font-black text-[var(--th-p2-text)] transition active:scale-95"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span>
                  {room.mode === "categories"
                    ? "حرف جديد"
                    : room.mode === "bara_salfa"
                    ? "تبديل الكلمة"
                    : "تبديل السؤال"}
                </span>
              </button>
            )}

            <button
              type="button"
              disabled={actionBusy}
              onClick={handleResetRound}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-2.5 py-1.5 text-xs font-black text-[var(--th-accent-text)] transition active:scale-95"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>إعادة الجولة</span>
            </button>

            <button
              type="button"
              disabled={actionBusy}
              onClick={handleReturnToMenu}
              className="inline-flex items-center gap-1 rounded-xl bg-[var(--th-p1)] px-2.5 py-1.5 text-xs font-black text-[var(--th-p1-on)] transition active:scale-95"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>القائمة</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Room Content Area */}
      {isWaitingForGuest ? (
        <WaitingRoom roomCode={roomCode} hostName={hostName} />
      ) : room.mode === "menu" ? (
        <div className="space-y-3">
          <GameMenu
            isHost={isHost}
            hostName={hostName}
            section={activeSection}
            playerCount={totalPlayers}
            playersList={players.list}
            busy={actionBusy}
            onSelectGame={handleSelectGame}
            onRequestKickPlayer={
              isHost
                ? (playerId, playerName) =>
                    setKickTarget({ id: playerId, name: playerName })
                : undefined
            }
          />

          <button
            type="button"
            onClick={() => void handleOpenSummary(isHost)}
            className="cyber-card-yellow flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3.5 text-sm font-black text-[var(--th-accent-text)] transition active:scale-[0.98]"
          >
            <Award className="h-5 w-5" />
            <span>
              {isHost
                ? isGroupOnly
                  ? "عرض ملخص الجلسة للجميع"
                  : "عرض ملخص الجلسة للطرفين"
                : "عرض ملخص الجلسة"}
            </span>
          </button>
        </div>
      ) : isTwoPlayerGameHidden ? (
        <section className="cyber-card-yellow rounded-3xl p-6 text-center space-y-4 animate-fade-in-up">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] text-[var(--th-accent-text)]">
            <Users className="h-6 w-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-black text-[var(--th-text)]">
              تم التحويل للوضع الجماعي ({totalPlayers} لاعبين)
            </h2>
            <p className="text-xs font-bold leading-relaxed text-[var(--th-text-secondary)]">
              ألعاب الشخصين (XO وذاكرة سريعة) تختفي تلقائياً عند وجود أكثر من
              لاعبين وتظهر الألعاب الجماعية مثل «إنسان حيوان جماد نبات بلاد».
            </p>
          </div>
          {isHost ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() => void handleSelectGame("categories")}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-[var(--th-p1)] px-4 py-3 text-xs font-black text-[var(--th-p1-on)] glow-pink transition active:scale-95 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4" />
                <span>افتح إنسان حيوان جماد</span>
              </button>
              <button
                type="button"
                disabled={actionBusy}
                onClick={handleReturnToMenu}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-4 py-3 text-xs font-black text-[var(--th-p2-text)] transition active:scale-95 disabled:opacity-60"
              >
                <LayoutGrid className="h-4 w-4" />
                <span>قائمة الألعاب الجماعية</span>
              </button>
            </div>
          ) : (
            <p className="text-xs font-bold text-[var(--th-text-muted)]">
              بانتظار {hostName} لاختيار لعبة جماعية...
            </p>
          )}
        </section>
      ) : room.mode === "xo" ? (
        <XoGame
          roomCode={roomCode}
          room={room}
          myKey={session.playerKey}
          hostName={hostName}
          guestName={guestName}
          onOpenSummary={() => void handleOpenSummary(isHost)}
        />
      ) : room.mode === "who_is_more" ? (
        <WhoIsMoreGame
          roomCode={roomCode}
          room={room}
          playersList={effectiveGamePlayers}
          myKey={session.playerKey}
          hostName={hostName}
          guestName={guestName}
        />
      ) : room.mode === "would_you_rather" ? (
        <WouldYouRatherGame
          roomCode={roomCode}
          room={room}
          playersList={effectiveGamePlayers}
          myKey={session.playerKey}
          hostName={hostName}
          guestName={guestName}
        />
      ) : room.mode === "truth_dare" ? (
        <TruthDareGame
          roomCode={roomCode}
          room={room}
          playersList={effectiveGamePlayers}
          myKey={session.playerKey}
          hostName={hostName}
          guestName={guestName}
        />
      ) : room.mode === "memory" ? (
        <MemoryGame
          roomCode={roomCode}
          room={room}
          myKey={session.playerKey}
          hostName={hostName}
          guestName={guestName}
          onOpenSummary={() => void handleOpenSummary(isHost)}
        />
      ) : room.mode === "mind_meld" ? (
        <MindMeldGame
          roomCode={roomCode}
          room={room}
          playersList={effectiveGamePlayers}
          myKey={session.playerKey}
          hostName={hostName}
          guestName={guestName}
        />
      ) : room.mode === "categories" ? (
        <CategoriesGame
          roomCode={roomCode}
          room={room}
          playersList={effectiveGamePlayers}
          myKey={session.playerKey}
          myName={myPlayerName}
          onOpenSummary={() => void handleOpenSummary(isHost)}
        />
      ) : room.mode === "bara_salfa" ? (
        <BaraSalfaGame
          roomCode={roomCode}
          room={room}
          playersList={effectiveGamePlayers}
          myKey={session.playerKey}
          onOpenSummary={() => void handleOpenSummary(isHost)}
        />
      ) : null}

      {/* Host Quick Kick Confirmation Dialog */}
      {isHost && kickTarget && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-label="تأكيد طرد اللاعب"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm animate-fade-in-up"
        >
          <div className="cyber-card-pink w-full max-w-xs rounded-3xl p-5 text-center space-y-4 shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-600/20 text-rose-500">
              <UserX className="h-6 w-6" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-base font-black text-[var(--th-text)]">
                طرد «{kickTarget.name}» من الغرفة؟
              </h3>
              <p className="text-xs font-bold leading-relaxed text-[var(--th-text-secondary)]">
                سيتم إخراجه فوراً من الغرفة وإعادة ضبط عدد اللاعبين النشطين حتى
                يستمر اللعب بدون توقف.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={kickBusy}
                onClick={() => setKickTarget(null)}
                className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-alt)] py-2.5 text-xs font-black text-[var(--th-text)] transition active:scale-95 disabled:opacity-60"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={kickBusy}
                onClick={() => void handleConfirmKickPlayer()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 py-2.5 text-xs font-black text-white shadow-md transition hover:bg-rose-500 active:scale-95 disabled:opacity-60"
              >
                {kickBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <UserX className="h-4 w-4" />
                )}
                <span>تأكيد الطرد</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Session Summary Card Modal */}
      <SessionSummaryModal
        open={summaryVisible}
        onClose={() => void handleCloseSummary()}
        roomCode={roomCode}
        room={room}
        hostName={hostName}
        guestName={guestName}
        playersList={players.list}
      />

      {/* Realtime Room Chat Drawer & Floating Button */}
      <RoomChat
        roomCode={roomCode}
        myRole={session.role}
        myName={myPlayerName}
        section={activeSection}
        listenerVersion={listenerVersion}
      />
    </main>
  );
}
