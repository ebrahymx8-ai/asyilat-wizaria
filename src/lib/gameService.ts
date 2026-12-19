import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { getDbOrThrow } from "./firebase";
import { MEMORY_SYMBOLS } from "./couplesData";
import {
  drawRandomQuestionId,
  findDilemmaById,
  findQuestionById,
  getDarePool,
  getMindMeldPool,
  getTruthPool,
  getWhoIsMorePool,
  getWouldYouRatherPool,
} from "./questionEngine";
import {
  DEFAULT_SECTION,
  isSpicyAllowedForSection,
  resolveRoomSection,
  type SectionId,
} from "./sections";
import type {
  ChatMessage,
  GameMode,
  GameStatePayload,
  MemoryCardItem,
  MemoryGameState,
  MindMeldState,
  PlayerDoc,
  PlayerKey,
  PlayerRole,
  RoomDoc,
  RoomSession,
  RoundTimerState,
  SessionStats,
  SharedHighlight,
  TimerDuration,
  TruthDareState,
  WhoIsMoreState,
  WouldYouRatherState,
  XoGameState,
} from "./types";

const ROOMS_COLLECTION = "couples_rooms";
const SESSION_PREFIX = "asyilat_wizaria_session_";
const MAX_HIGHLIGHTS = 14;
const CYCLE_RECYCLE_MESSAGE = "بدأت جولة أسئلة جديدة ✨";

/* =========================================================
   Helpers: Shuffling, Stats, Timer & Session Storage
   ========================================================= */

function createShuffledIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getOtherPlayer(player: PlayerKey): PlayerKey {
  return player === "p1" ? "p2" : "p1";
}

function generateFourDigitCode(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function getSafeSessionStats(stats?: SessionStats): SessionStats {
  return {
    totalRounds: stats?.totalRounds ?? 0,
    compatibilityRounds: stats?.compatibilityRounds ?? 0,
    highlights: Array.isArray(stats?.highlights) ? stats.highlights : [],
  };
}

function appendHighlight(
  current: SharedHighlight[],
  item: SharedHighlight
): SharedHighlight[] {
  const next = [item, ...current];
  return next.slice(0, MAX_HIGHLIGHTS);
}

function refreshTimerIfActive(timer?: RoundTimerState): RoundTimerState {
  const durationSec: TimerDuration = timer?.durationSec ?? 0;
  return {
    durationSec,
    startedAtMs: durationSec > 0 ? Date.now() : null,
  };
}

export function saveRoomSession(session: RoomSession): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${SESSION_PREFIX}${session.roomCode}`;
    const value = JSON.stringify(session);
    window.sessionStorage.setItem(key, value);
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function loadRoomSession(roomCode: string): RoomSession | null {
  if (typeof window === "undefined") return null;
  try {
    const key = `${SESSION_PREFIX}${roomCode}`;
    const raw =
      window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RoomSession;
    if (
      parsed &&
      parsed.roomCode === roomCode &&
      (parsed.playerKey === "p1" || parsed.playerKey === "p2") &&
      typeof parsed.name === "string"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearRoomSession(roomCode: string): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${SESSION_PREFIX}${roomCode}`;
    window.sessionStorage.removeItem(key);
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

/* =========================================================
   Initial Game State Builders (Pure Random + usedQuestionIds)
   ========================================================= */

export function buildInitialGameState(
  mode: GameMode,
  previousXoStarter?: PlayerKey,
  previousXoRound?: number,
  spicyMode = false,
  section: SectionId = DEFAULT_SECTION
): { gameState: GameStatePayload; currentTurn: PlayerKey } {
  switch (mode) {
    case "xo": {
      const starter: PlayerKey = previousXoStarter
        ? getOtherPlayer(previousXoStarter)
        : "p1";
      const state: XoGameState = {
        board: Array(9).fill(null),
        winner: null,
        winningLine: null,
        roundNumber: (previousXoRound ?? 0) + 1,
        starter,
      };
      return { gameState: state, currentTurn: starter };
    }

    case "who_is_more": {
      const draw = drawRandomQuestionId(
        getWhoIsMorePool(section),
        [],
        spicyMode
      );
      const state: WhoIsMoreState = {
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: null,
        answers: { p1: null, p2: null },
        revealed: false,
        matched: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "would_you_rather": {
      const draw = drawRandomQuestionId(
        getWouldYouRatherPool(section),
        [],
        spicyMode
      );
      const state: WouldYouRatherState = {
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: null,
        answers: { p1: null, p2: null },
        revealed: false,
        matched: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "truth_dare": {
      const state: TruthDareState = {
        cardType: null,
        currentQuestionId: null,
        usedQuestionIds: [],
        cycleNotice: null,
        skipsRemaining: { p1: 2, p2: 2 },
        completedCount: 0,
        lastAction: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "memory": {
      const doubled = [...MEMORY_SYMBOLS, ...MEMORY_SYMBOLS];
      const shuffledOrder = createShuffledIndices(doubled.length);
      const cards: MemoryCardItem[] = shuffledOrder.map((symIdx, idx) => ({
        id: idx,
        symbolId: doubled[symIdx].id,
        matchedBy: null,
      }));
      const state: MemoryGameState = {
        cards,
        flippedIndices: [],
        locked: false,
        pairScores: { p1: 0, p2: 0 },
        finished: false,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "mind_meld": {
      const draw = drawRandomQuestionId(
        getMindMeldPool(section),
        [],
        spicyMode
      );
      const state: MindMeldState = {
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: null,
        answers: { p1: null, p2: null },
        revealed: false,
        pointAwarded: false,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "menu":
    default:
      return { gameState: {}, currentTurn: "p1" };
  }
}

/* =========================================================
   Room Creation, Joining, Presence & Realtime Subscriptions
   ========================================================= */

export async function createRoom(
  hostName: string,
  initialSection: SectionId = DEFAULT_SECTION
): Promise<RoomSession> {
  const cleanName = hostName.trim();
  if (!cleanName) {
    throw new Error("يرجى إدخال اسم المضيف أولاً.");
  }

  const db = getDbOrThrow();
  let roomCode = "";

  for (let attempt = 0; attempt < 12; attempt++) {
    const candidate = generateFourDigitCode();
    const roomRef = doc(db, ROOMS_COLLECTION, candidate);
    const snap = await getDoc(roomRef);
    if (!snap.exists()) {
      roomCode = candidate;
      break;
    }
  }

  if (!roomCode) {
    throw new Error("تعذر توليد رقم غرفة فريد حالياً، حاول مرة أخرى.");
  }

  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const hostPlayerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", "p1");

  await setDoc(roomRef, {
    hostName: cleanName,
    guestCode: roomCode,
    status: "waiting",
    mode: "menu",
    section: initialSection,
    spicyMode: false,
    currentTurn: "p1",
    scores: {
      p1: 0,
      p2: 0,
      matchCount: 0,
    },
    gameState: {},
    roundTimer: {
      durationSec: 0,
      startedAtMs: null,
    } satisfies RoundTimerState,
    sessionStats: {
      totalRounds: 0,
      compatibilityRounds: 0,
      highlights: [],
    } satisfies SessionStats,
    summaryOpen: false,
    updatedAt: serverTimestamp(),
  });

  await setDoc(hostPlayerRef, {
    name: cleanName,
    role: "host",
    isReady: true,
    lastAnswer: null,
    joinedAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
  });

  const session: RoomSession = {
    roomCode,
    playerKey: "p1",
    role: "host",
    name: cleanName,
  };
  saveRoomSession(session);
  return session;
}

export async function joinRoom(
  rawCode: string,
  guestName: string
): Promise<RoomSession> {
  const roomCode = rawCode.trim();
  const cleanName = guestName.trim();

  if (!/^\d{4}$/.test(roomCode)) {
    throw new Error("رقم الغرفة يجب أن يتكون من 4 أرقام صحيحة.");
  }
  if (!cleanName) {
    throw new Error("يرجى إدخال اسمك قبل الدخول.");
  }

  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const roomSnap = await getDoc(roomRef);

  if (!roomSnap.exists()) {
    throw new Error("لم يتم العثور على غرفة بهذا الرقم. تأكد من رقم الضيف.");
  }

  const guestPlayerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", "p2");

  await setDoc(guestPlayerRef, {
    name: cleanName,
    role: "guest",
    isReady: true,
    lastAnswer: null,
    joinedAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
  });

  await updateDoc(roomRef, {
    status: "active",
    updatedAt: serverTimestamp(),
  });

  const session: RoomSession = {
    roomCode,
    playerKey: "p2",
    role: "guest",
    name: cleanName,
  };
  saveRoomSession(session);
  return session;
}

export function subscribeToRoom(
  roomCode: string,
  onData: (room: RoomDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  return onSnapshot(
    roomRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(snapshot.data() as RoomDoc);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export function subscribeToPlayers(
  roomCode: string,
  onData: (players: { p1: PlayerDoc | null; p2: PlayerDoc | null }) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getDbOrThrow();
  const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");

  return onSnapshot(
    playersCol,
    (snapshot) => {
      let p1: PlayerDoc | null = null;
      let p2: PlayerDoc | null = null;
      snapshot.forEach((docSnap) => {
        if (docSnap.id === "p1") p1 = docSnap.data() as PlayerDoc;
        if (docSnap.id === "p2") p2 = docSnap.data() as PlayerDoc;
      });
      onData({ p1, p2 });
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

export async function sendPlayerHeartbeat(
  roomCode: string,
  playerKey: PlayerKey
): Promise<void> {
  const db = getDbOrThrow();
  const playerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", playerKey);
  await setDoc(
    playerRef,
    {
      lastSeen: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function resyncRoomSnapshot(roomCode: string): Promise<{
  room: RoomDoc | null;
  players: { p1: PlayerDoc | null; p2: PlayerDoc | null };
}> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");

  let roomSnap;
  let playersSnap;
  try {
    [roomSnap, playersSnap] = await Promise.all([
      getDocFromServer(roomRef),
      getDocsFromServer(playersCol),
    ]);
  } catch {
    [roomSnap, playersSnap] = await Promise.all([
      getDoc(roomRef),
      getDocs(playersCol),
    ]);
  }

  let p1: PlayerDoc | null = null;
  let p2: PlayerDoc | null = null;
  playersSnap.forEach((docSnap) => {
    if (docSnap.id === "p1") p1 = docSnap.data() as PlayerDoc;
    if (docSnap.id === "p2") p2 = docSnap.data() as PlayerDoc;
  });

  return {
    room: roomSnap.exists() ? (roomSnap.data() as RoomDoc) : null,
    players: { p1, p2 },
  };
}

/* =========================================================
   Host Navigation, Section, Spicy, Timer, Summary & Skip
   ========================================================= */

export async function selectGameMode(
  roomCode: string,
  mode: GameMode
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const section = resolveRoomSection(room);
    const spicyMode =
      isSpicyAllowedForSection(section) && Boolean(room.spicyMode);
    const { gameState, currentTurn } = buildInitialGameState(
      mode,
      undefined,
      undefined,
      spicyMode,
      section
    );
    const shouldStartTimer =
      (mode === "memory" || mode === "truth_dare") &&
      (room.roundTimer?.durationSec ?? 0) > 0;

    tx.update(roomRef, {
      mode,
      currentTurn,
      gameState,
      summaryOpen: false,
      roundTimer: {
        durationSec: room.roundTimer?.durationSec ?? 0,
        startedAtMs: shouldStartTimer ? Date.now() : null,
      } satisfies RoundTimerState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function updateRoomSection(
  roomCode: string,
  nextSection: SectionId
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const spicyMode =
      isSpicyAllowedForSection(nextSection) && Boolean(room.spicyMode);

    if (
      room.mode === "who_is_more" ||
      room.mode === "would_you_rather" ||
      room.mode === "mind_meld" ||
      room.mode === "truth_dare"
    ) {
      const { gameState } = buildInitialGameState(
        room.mode,
        undefined,
        undefined,
        spicyMode,
        nextSection
      );
      tx.update(roomRef, {
        section: nextSection,
        spicyMode,
        gameState,
        roundTimer:
          room.mode === "truth_dare"
            ? {
                durationSec: room.roundTimer?.durationSec ?? 0,
                startedAtMs: null,
              }
            : room.roundTimer ?? { durationSec: 0, startedAtMs: null },
        updatedAt: serverTimestamp(),
      });
      return;
    }

    tx.update(roomRef, {
      section: nextSection,
      spicyMode,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function toggleRoomSpicyMode(
  roomCode: string,
  enabled: boolean
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const section = resolveRoomSection(room);

    // Kids section strictly disallows spicy mode
    if (!isSpicyAllowedForSection(section)) {
      tx.update(roomRef, {
        spicyMode: false,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "who_is_more") {
      const pool = getWhoIsMorePool(section);
      const state = room.gameState as WhoIsMoreState;
      const curItem = findQuestionById(pool, state?.currentQuestionId);
      const nobodyAnswered =
        state?.answers?.p1 === null && state?.answers?.p2 === null;

      if ((!enabled && curItem.spicy) || (enabled && nobodyAnswered && !curItem.spicy)) {
        const draw = drawRandomQuestionId(
          pool,
          state?.usedQuestionIds ?? [],
          enabled,
          curItem.id
        );
        tx.update(roomRef, {
          spicyMode: enabled,
          gameState: {
            currentQuestionId: draw.questionId,
            usedQuestionIds: draw.usedQuestionIds,
            cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
            answers: { p1: null, p2: null },
            revealed: false,
            matched: null,
          } satisfies WhoIsMoreState,
          updatedAt: serverTimestamp(),
        });
        return;
      }
    }

    if (room.mode === "would_you_rather") {
      const pool = getWouldYouRatherPool(section);
      const state = room.gameState as WouldYouRatherState;
      const curItem = findDilemmaById(pool, state?.currentQuestionId);
      const nobodyAnswered =
        state?.answers?.p1 === null && state?.answers?.p2 === null;

      if ((!enabled && curItem.spicy) || (enabled && nobodyAnswered && !curItem.spicy)) {
        const draw = drawRandomQuestionId(
          pool,
          state?.usedQuestionIds ?? [],
          enabled,
          curItem.id
        );
        tx.update(roomRef, {
          spicyMode: enabled,
          gameState: {
            currentQuestionId: draw.questionId,
            usedQuestionIds: draw.usedQuestionIds,
            cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
            answers: { p1: null, p2: null },
            revealed: false,
            matched: null,
          } satisfies WouldYouRatherState,
          updatedAt: serverTimestamp(),
        });
        return;
      }
    }

    if (room.mode === "mind_meld") {
      const pool = getMindMeldPool(section);
      const state = room.gameState as MindMeldState;
      const curItem = findQuestionById(pool, state?.currentQuestionId);
      const nobodyAnswered =
        state?.answers?.p1 === null && state?.answers?.p2 === null;

      if ((!enabled && curItem.spicy) || (enabled && nobodyAnswered && !curItem.spicy)) {
        const draw = drawRandomQuestionId(
          pool,
          state?.usedQuestionIds ?? [],
          enabled,
          curItem.id
        );
        tx.update(roomRef, {
          spicyMode: enabled,
          gameState: {
            currentQuestionId: draw.questionId,
            usedQuestionIds: draw.usedQuestionIds,
            cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
            answers: { p1: null, p2: null },
            revealed: false,
            pointAwarded: false,
          } satisfies MindMeldState,
          updatedAt: serverTimestamp(),
        });
        return;
      }
    }

    if (room.mode === "truth_dare") {
      const state = room.gameState as TruthDareState;
      if (!enabled && state?.cardType) {
        const pool =
          state.cardType === "truth"
            ? getTruthPool(section)
            : getDarePool(section);
        const curItem = findQuestionById(
          pool,
          state.currentQuestionId,
          state.cardIndex
        );
        if (curItem.spicy) {
          const draw = drawRandomQuestionId(
            pool,
            state.usedQuestionIds ?? [],
            false,
            curItem.id
          );
          tx.update(roomRef, {
            spicyMode: false,
            roundTimer: refreshTimerIfActive(room.roundTimer),
            gameState: {
              ...state,
              currentQuestionId: draw.questionId,
              usedQuestionIds: draw.usedQuestionIds,
              cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
              lastAction: "تم إيقاف وضع «محرج جداً» وتبديل البطاقة",
            } satisfies TruthDareState,
            updatedAt: serverTimestamp(),
          });
          return;
        }
      }
    }

    tx.update(roomRef, {
      spicyMode: enabled,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function setRoomSummaryOpen(
  roomCode: string,
  open: boolean
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await updateDoc(roomRef, {
    summaryOpen: open,
    updatedAt: serverTimestamp(),
  });
}

export async function setRoundTimerDuration(
  roomCode: string,
  durationSec: TimerDuration
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await updateDoc(roomRef, {
    roundTimer: {
      durationSec,
      startedAtMs: durationSec > 0 ? Date.now() : null,
    } satisfies RoundTimerState,
    updatedAt: serverTimestamp(),
  });
}

export async function restartRoundTimer(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const durationSec = room.roundTimer?.durationSec ?? 0;
    if (durationSec <= 0) return;

    tx.update(roomRef, {
      roundTimer: {
        durationSec,
        startedAtMs: Date.now(),
      } satisfies RoundTimerState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function returnToMenu(roomCode: string): Promise<void> {
  await selectGameMode(roomCode, "menu");
}

export async function resetCurrentRound(
  roomCode: string,
  currentRoom: RoomDoc
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const nextTimer = refreshTimerIfActive(currentRoom.roundTimer);
  const section = resolveRoomSection(currentRoom);

  if (currentRoom.mode === "xo") {
    const xoState = currentRoom.gameState as XoGameState;
    const { gameState, currentTurn } = buildInitialGameState(
      "xo",
      xoState?.starter ?? "p1",
      xoState?.roundNumber ?? 1,
      Boolean(currentRoom.spicyMode),
      section
    );
    await updateDoc(roomRef, {
      currentTurn,
      gameState,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const { gameState, currentTurn } = buildInitialGameState(
    currentRoom.mode,
    undefined,
    undefined,
    isSpicyAllowedForSection(section) && Boolean(currentRoom.spicyMode),
    section
  );
  await updateDoc(roomRef, {
    currentTurn,
    gameState,
    roundTimer: nextTimer,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Host-only instant question/card skip with pure random draw, usedQuestionIds tracking,
 * and automatic seamless recycling when the bank completes a full cycle.
 */
export async function skipCurrentQuestionAsHost(
  roomCode: string
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const section = resolveRoomSection(room);
    const spicyMode =
      isSpicyAllowedForSection(section) && Boolean(room.spicyMode);

    if (room.mode === "who_is_more") {
      const pool = getWhoIsMorePool(section);
      const state = room.gameState as WhoIsMoreState;
      const draw = drawRandomQuestionId(
        pool,
        state?.usedQuestionIds ?? [],
        spicyMode,
        state?.currentQuestionId
      );
      tx.update(roomRef, {
        gameState: {
          currentQuestionId: draw.questionId,
          usedQuestionIds: draw.usedQuestionIds,
          cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
          answers: { p1: null, p2: null },
          revealed: false,
          matched: null,
        } satisfies WhoIsMoreState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "would_you_rather") {
      const pool = getWouldYouRatherPool(section);
      const state = room.gameState as WouldYouRatherState;
      const draw = drawRandomQuestionId(
        pool,
        state?.usedQuestionIds ?? [],
        spicyMode,
        state?.currentQuestionId
      );
      tx.update(roomRef, {
        gameState: {
          currentQuestionId: draw.questionId,
          usedQuestionIds: draw.usedQuestionIds,
          cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
          answers: { p1: null, p2: null },
          revealed: false,
          matched: null,
        } satisfies WouldYouRatherState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "mind_meld") {
      const pool = getMindMeldPool(section);
      const state = room.gameState as MindMeldState;
      const draw = drawRandomQuestionId(
        pool,
        state?.usedQuestionIds ?? [],
        spicyMode,
        state?.currentQuestionId
      );
      tx.update(roomRef, {
        gameState: {
          currentQuestionId: draw.questionId,
          usedQuestionIds: draw.usedQuestionIds,
          cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
          answers: { p1: null, p2: null },
          revealed: false,
          pointAwarded: false,
        } satisfies MindMeldState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "truth_dare") {
      const state = room.gameState as TruthDareState;
      const targetType: "truth" | "dare" =
        state?.cardType ?? (Math.random() < 0.5 ? "truth" : "dare");
      const pool =
        targetType === "truth"
          ? getTruthPool(section)
          : getDarePool(section);
      const draw = drawRandomQuestionId(
        pool,
        state?.usedQuestionIds ?? [],
        spicyMode,
        state?.currentQuestionId
      );
      tx.update(roomRef, {
        roundTimer: refreshTimerIfActive(room.roundTimer),
        gameState: {
          ...state,
          cardType: targetType,
          currentQuestionId: draw.questionId,
          usedQuestionIds: draw.usedQuestionIds,
          cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
          lastAction: "قام المضيف بتبديل البطاقة فوراً ⚡",
        } satisfies TruthDareState,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

/* =========================================================
   Game 1: XO (Tic-Tac-Toe Realtime)
   ========================================================= */

const XO_WIN_LINES: number[][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function evaluateXoWinner(board: Array<PlayerKey | null>): {
  winner: PlayerKey | "draw" | null;
  winningLine: number[] | null;
} {
  for (const line of XO_WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], winningLine: line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: "draw", winningLine: null };
  }
  return { winner: null, winningLine: null };
}

export async function playXoMove(
  roomCode: string,
  playerKey: PlayerKey,
  cellIndex: number
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;

    const room = snap.data() as RoomDoc;
    if (room.mode !== "xo") return;
    if (room.currentTurn !== playerKey) return;

    const state = room.gameState as XoGameState;
    if (state.winner !== null) return;
    if (cellIndex < 0 || cellIndex > 8 || state.board[cellIndex] !== null) {
      return;
    }

    const nextBoard = [...state.board];
    nextBoard[cellIndex] = playerKey;

    const { winner, winningLine } = evaluateXoWinner(nextBoard);
    const nextScores = { ...room.scores };
    if (winner === "p1" || winner === "p2") {
      nextScores[winner] = (nextScores[winner] ?? 0) + 1;
    }

    const stats = getSafeSessionStats(room.sessionStats);
    const nextStats: SessionStats = winner
      ? { ...stats, totalRounds: stats.totalRounds + 1 }
      : stats;

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: nextStats,
      currentTurn: winner ? room.currentTurn : getOtherPlayer(playerKey),
      gameState: {
        ...state,
        board: nextBoard,
        winner,
        winningLine,
      } satisfies XoGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

/* =========================================================
   Game 2: Who Is More Likely («مين أكثر؟»)
   ========================================================= */

export async function submitWhoIsMoreAnswer(
  roomCode: string,
  playerKey: PlayerKey,
  pickedPlayer: PlayerKey,
  playerNames?: { hostName: string; guestName: string }
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const playerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", playerKey);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;

    const room = snap.data() as RoomDoc;
    if (room.mode !== "who_is_more") return;

    const state = room.gameState as WhoIsMoreState;
    if (state.revealed || state.answers[playerKey] !== null) return;

    const nextAnswers = {
      ...state.answers,
      [playerKey]: pickedPlayer,
    };

    const bothAnswered = nextAnswers.p1 !== null && nextAnswers.p2 !== null;
    const matched = bothAnswered ? nextAnswers.p1 === nextAnswers.p2 : null;
    const nextScores = { ...room.scores };
    if (bothAnswered && matched) {
      nextScores.matchCount = (nextScores.matchCount ?? 0) + 1;
    }

    let nextStats = getSafeSessionStats(room.sessionStats);
    if (bothAnswered) {
      const pool = getWhoIsMorePool(resolveRoomSection(room));
      const legacyIdx =
        state.order && typeof state.step === "number"
          ? state.order[state.step % state.order.length]
          : null;
      const qItem = findQuestionById(pool, state.currentQuestionId, legacyIdx);
      const hName = playerNames?.hostName || room.hostName || "المضيف";
      const gName = playerNames?.guestName || "الضيف";

      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "who_is_more",
          question: qItem.text,
          p1Answer: nextAnswers.p1 === "p1" ? hName : gName,
          p2Answer: nextAnswers.p2 === "p1" ? hName : gName,
          matched: Boolean(matched),
          createdAt: Date.now(),
        }),
      };
    }

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: nextStats,
      gameState: {
        ...state,
        answers: nextAnswers,
        revealed: bothAnswered,
        matched,
      } satisfies WhoIsMoreState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: pickedPlayer,
      lastSeen: serverTimestamp(),
    });
  });
}

export async function nextWhoIsMoreQuestion(roomCode: string): Promise<void> {
  await skipCurrentQuestionAsHost(roomCode);
}

/* =========================================================
   Game 3: Would You Rather («وش تختار؟»)
   ========================================================= */

export async function submitWouldYouRatherAnswer(
  roomCode: string,
  playerKey: PlayerKey,
  choice: "A" | "B"
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const playerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", playerKey);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;

    const room = snap.data() as RoomDoc;
    if (room.mode !== "would_you_rather") return;

    const state = room.gameState as WouldYouRatherState;
    if (state.revealed || state.answers[playerKey] !== null) return;

    const nextAnswers = {
      ...state.answers,
      [playerKey]: choice,
    };

    const bothAnswered = nextAnswers.p1 !== null && nextAnswers.p2 !== null;
    const matched = bothAnswered ? nextAnswers.p1 === nextAnswers.p2 : null;
    const nextScores = { ...room.scores };
    if (bothAnswered && matched) {
      nextScores.matchCount = (nextScores.matchCount ?? 0) + 1;
    }

    let nextStats = getSafeSessionStats(room.sessionStats);
    if (bothAnswered) {
      const pool = getWouldYouRatherPool(resolveRoomSection(room));
      const legacyIdx =
        state.order && typeof state.step === "number"
          ? state.order[state.step % state.order.length]
          : null;
      const item = findDilemmaById(pool, state.currentQuestionId, legacyIdx);

      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "would_you_rather",
          question: `${item.optionA} / ${item.optionB}`,
          p1Answer: nextAnswers.p1 === "A" ? item.optionA : item.optionB,
          p2Answer: nextAnswers.p2 === "A" ? item.optionA : item.optionB,
          matched: Boolean(matched),
          createdAt: Date.now(),
        }),
      };
    }

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: nextStats,
      gameState: {
        ...state,
        answers: nextAnswers,
        revealed: bothAnswered,
        matched,
      } satisfies WouldYouRatherState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: choice,
      lastSeen: serverTimestamp(),
    });
  });
}

export async function nextWouldYouRatherQuestion(
  roomCode: string
): Promise<void> {
  await skipCurrentQuestionAsHost(roomCode);
}

/* =========================================================
   Game 4: Truth or Dare («صراحة أو تحدٍ خفيف»)
   ========================================================= */

export async function drawTruthOrDareCard(
  roomCode: string,
  playerKey: PlayerKey,
  cardType: "truth" | "dare"
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerKey) return;

    const section = resolveRoomSection(room);
    const state = room.gameState as TruthDareState;
    const spicyMode =
      isSpicyAllowedForSection(section) && Boolean(room.spicyMode);
    const nextTimer = refreshTimerIfActive(room.roundTimer);
    const pool =
      cardType === "truth" ? getTruthPool(section) : getDarePool(section);

    const draw = drawRandomQuestionId(
      pool,
      state.usedQuestionIds ?? [],
      spicyMode,
      state.currentQuestionId
    );

    tx.update(roomRef, {
      roundTimer: nextTimer,
      gameState: {
        ...state,
        cardType,
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
        lastAction: null,
      } satisfies TruthDareState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function skipTruthOrDareCard(
  roomCode: string,
  playerKey: PlayerKey
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerKey) return;

    const state = room.gameState as TruthDareState;
    const remaining = state.skipsRemaining?.[playerKey] ?? 0;
    if (!state.cardType || remaining <= 0) return;

    const section = resolveRoomSection(room);
    const pool =
      state.cardType === "truth"
        ? getTruthPool(section)
        : getDarePool(section);

    const draw = drawRandomQuestionId(
      pool,
      state.usedQuestionIds ?? [],
      isSpicyAllowedForSection(section) && Boolean(room.spicyMode),
      state.currentQuestionId
    );

    tx.update(roomRef, {
      roundTimer: refreshTimerIfActive(room.roundTimer),
      gameState: {
        ...state,
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: draw.recycled ? CYCLE_RECYCLE_MESSAGE : null,
        skipsRemaining: {
          ...state.skipsRemaining,
          [playerKey]: remaining - 1,
        },
        lastAction: "تم تبديل البطاقة باستخدام تخطي",
      } satisfies TruthDareState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function completeTruthOrDareCard(
  roomCode: string,
  playerKey: PlayerKey
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "truth_dare" || room.currentTurn !== playerKey) return;

    const state = room.gameState as TruthDareState;
    if (!state.cardType) return;

    const nextScores = {
      ...room.scores,
      [playerKey]: (room.scores[playerKey] ?? 0) + 1,
    };
    const stats = getSafeSessionStats(room.sessionStats);

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: {
        ...stats,
        totalRounds: stats.totalRounds + 1,
      } satisfies SessionStats,
      currentTurn: getOtherPlayer(playerKey),
      roundTimer: {
        durationSec: room.roundTimer?.durationSec ?? 0,
        startedAtMs: null,
      } satisfies RoundTimerState,
      gameState: {
        ...state,
        cardType: null,
        currentQuestionId: null,
        cycleNotice: null,
        completedCount: (state.completedCount ?? 0) + 1,
        lastAction: "تم تنفيذ البطاقة بنجاح (+1 نقطة)",
      } satisfies TruthDareState,
      updatedAt: serverTimestamp(),
    });
  });
}

/* =========================================================
   Game 5: Memory Match («ذاكرة سريعة» 4x4)
   ========================================================= */

export async function flipMemoryCard(
  roomCode: string,
  playerKey: PlayerKey,
  cardIndex: number
): Promise<{ isMismatch: boolean }> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  let isMismatch = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "memory" || room.currentTurn !== playerKey) return;

    const state = room.gameState as MemoryGameState;
    if (state.locked || state.finished) return;
    const card = state.cards[cardIndex];
    if (!card || card.matchedBy !== null) return;
    if (state.flippedIndices.includes(cardIndex)) return;
    if (state.flippedIndices.length >= 2) return;

    const nextFlipped = [...state.flippedIndices, cardIndex];

    if (nextFlipped.length === 1) {
      tx.update(roomRef, {
        gameState: {
          ...state,
          flippedIndices: nextFlipped,
        } satisfies MemoryGameState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const [firstIdx, secondIdx] = nextFlipped;
    const firstCard = state.cards[firstIdx];
    const secondCard = state.cards[secondIdx];

    if (firstCard.symbolId === secondCard.symbolId) {
      const nextCards = state.cards.map((c, idx) =>
        idx === firstIdx || idx === secondIdx
          ? { ...c, matchedBy: playerKey }
          : c
      );
      const nextPairScores = {
        ...state.pairScores,
        [playerKey]: (state.pairScores[playerKey] ?? 0) + 1,
      };
      const nextScores = {
        ...room.scores,
        [playerKey]: (room.scores[playerKey] ?? 0) + 1,
      };
      const finished = nextCards.every((c) => c.matchedBy !== null);
      const stats = getSafeSessionStats(room.sessionStats);

      tx.update(roomRef, {
        scores: nextScores,
        sessionStats: finished
          ? { ...stats, totalRounds: stats.totalRounds + 1 }
          : stats,
        currentTurn: playerKey,
        roundTimer: finished
          ? {
              durationSec: room.roundTimer?.durationSec ?? 0,
              startedAtMs: null,
            }
          : refreshTimerIfActive(room.roundTimer),
        gameState: {
          ...state,
          cards: nextCards,
          flippedIndices: [],
          locked: false,
          pairScores: nextPairScores,
          finished,
        } satisfies MemoryGameState,
        updatedAt: serverTimestamp(),
      });
    } else {
      isMismatch = true;
      tx.update(roomRef, {
        gameState: {
          ...state,
          flippedIndices: nextFlipped,
          locked: true,
        } satisfies MemoryGameState,
        updatedAt: serverTimestamp(),
      });
    }
  });

  return { isMismatch };
}

export async function resolveMemoryMismatch(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "memory") return;

    const state = room.gameState as MemoryGameState;
    if (!state.locked) return;

    tx.update(roomRef, {
      currentTurn: getOtherPlayer(room.currentTurn),
      roundTimer: refreshTimerIfActive(room.roundTimer),
      gameState: {
        ...state,
        flippedIndices: [],
        locked: false,
      } satisfies MemoryGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

/* =========================================================
   Game 6: Mind Meld («تخمين الإجابة»)
   ========================================================= */

export async function submitMindMeldAnswer(
  roomCode: string,
  playerKey: PlayerKey,
  rawAnswer: string
): Promise<void> {
  const answer = rawAnswer.trim();
  if (!answer) return;

  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const playerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", playerKey);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const state = room.gameState as MindMeldState;
    if (state.revealed || state.answers[playerKey] !== null) return;

    const nextAnswers = {
      ...state.answers,
      [playerKey]: answer,
    };
    const bothAnswered = nextAnswers.p1 !== null && nextAnswers.p2 !== null;

    let nextStats = getSafeSessionStats(room.sessionStats);
    if (bothAnswered) {
      const pool = getMindMeldPool(resolveRoomSection(room));
      const legacyIdx =
        state.order && typeof state.step === "number"
          ? state.order[state.step % state.order.length]
          : null;
      const qItem = findQuestionById(pool, state.currentQuestionId, legacyIdx);

      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "mind_meld",
          question: qItem.text,
          p1Answer: nextAnswers.p1 ?? "",
          p2Answer: nextAnswers.p2 ?? "",
          matched: false,
          createdAt: Date.now(),
        }),
      };
    }

    tx.update(roomRef, {
      sessionStats: nextStats,
      gameState: {
        ...state,
        answers: nextAnswers,
        revealed: bothAnswered,
      } satisfies MindMeldState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: answer,
      lastSeen: serverTimestamp(),
    });
  });
}

export async function awardMindMeldMatch(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const state = room.gameState as MindMeldState;
    if (!state.revealed || state.pointAwarded) return;

    const stats = getSafeSessionStats(room.sessionStats);
    const updatedHighlights = stats.highlights.map((h, idx) =>
      idx === 0 && h.game === "mind_meld" ? { ...h, matched: true } : h
    );

    tx.update(roomRef, {
      scores: {
        ...room.scores,
        matchCount: (room.scores.matchCount ?? 0) + 1,
      },
      sessionStats: {
        ...stats,
        highlights: updatedHighlights,
      } satisfies SessionStats,
      gameState: {
        ...state,
        pointAwarded: true,
      } satisfies MindMeldState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function nextMindMeldQuestion(roomCode: string): Promise<void> {
  await skipCurrentQuestionAsHost(roomCode);
}

/* =========================================================
   Realtime Room Chat (couples_rooms/{roomCode}/messages)
   ========================================================= */

export const MAX_CHAT_MESSAGE_LENGTH = 250;

export async function sendRoomMessage(
  roomCode: string,
  senderRole: PlayerRole,
  senderName: string,
  rawText: string
): Promise<void> {
  const cleanText = rawText.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
  if (!cleanText) return;

  const db = getDbOrThrow();
  const messagesCol = collection(db, ROOMS_COLLECTION, roomCode, "messages");
  const newMsgRef = doc(messagesCol);

  await setDoc(newMsgRef, {
    id: newMsgRef.id,
    senderRole,
    senderName: senderName.trim() || (senderRole === "host" ? "المضيف" : "الضيف"),
    text: cleanText,
    createdAt: serverTimestamp(),
  });
}

export function subscribeToRoomMessages(
  roomCode: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getDbOrThrow();
  const messagesCol = collection(db, ROOMS_COLLECTION, roomCode, "messages");
  const messagesQuery = query(
    messagesCol,
    orderBy("createdAt", "asc"),
    limitToLast(120)
  );

  return onSnapshot(
    messagesQuery,
    (snapshot) => {
      const list: ChatMessage[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        list.push({
          id: typeof data.id === "string" && data.id ? data.id : docSnap.id,
          senderRole: data.senderRole === "host" ? "host" : "guest",
          senderName:
            typeof data.senderName === "string" ? data.senderName : "لاعب",
          text: typeof data.text === "string" ? data.text : "",
          createdAt: data.createdAt ?? null,
        });
      });
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}
