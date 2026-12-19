import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { getDbOrThrow } from "./firebase";
import {
  getDareItems,
  getMindMeldItems,
  getTruthItems,
  getWhoIsMoreItems,
  getWouldYouRatherItems,
  MEMORY_SYMBOLS,
} from "./couplesData";
import {
  DEFAULT_SECTION,
  resolveRoomSection,
  type SectionId,
} from "./sections";
import type {
  GameMode,
  GameStatePayload,
  MemoryCardItem,
  MemoryGameState,
  MindMeldState,
  PlayerDoc,
  PlayerKey,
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

/* =========================================================
   Helpers: Shuffling, Decks, Stats, Timer & Session Storage
   ========================================================= */

function createShuffledIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function shuffleArray<T>(input: T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createDeckIndices(
  items: ReadonlyArray<{ spicy?: boolean }>,
  spicyMode: boolean
): number[] {
  const classicIndices: number[] = [];
  const spicyIndices: number[] = [];

  items.forEach((item, idx) => {
    if (item.spicy) spicyIndices.push(idx);
    else classicIndices.push(idx);
  });

  if (!spicyMode) {
    return shuffleArray(classicIndices);
  }
  // When Spicy Mode is ON, serve spicy cards first (shuffled) then classic cards
  return [...shuffleArray(spicyIndices), ...shuffleArray(classicIndices)];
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
   Initial Game State Builders (Section-Aware)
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
      const state: WhoIsMoreState = {
        order: createDeckIndices(getWhoIsMoreItems(section), spicyMode),
        step: 0,
        answers: { p1: null, p2: null },
        revealed: false,
        matched: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "would_you_rather": {
      const state: WouldYouRatherState = {
        order: createDeckIndices(getWouldYouRatherItems(section), spicyMode),
        step: 0,
        answers: { p1: null, p2: null },
        revealed: false,
        matched: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "truth_dare": {
      const state: TruthDareState = {
        cardType: null,
        cardIndex: null,
        usedTruth: [],
        usedDare: [],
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
      const state: MindMeldState = {
        order: createDeckIndices(getMindMeldItems(section), spicyMode),
        step: 0,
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
    const spicyMode = Boolean(room.spicyMode);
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

/**
 * Host switches the room's active section (couples / boys / girls) live in Firestore.
 * Immediately switches both the visual style AND the active question deck for both players.
 */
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
    const spicyMode = Boolean(room.spicyMode);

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

    if (room.mode === "who_is_more") {
      const items = getWhoIsMoreItems(section);
      const state = room.gameState as WhoIsMoreState;
      const curIdx = state?.order?.[state.step ?? 0] ?? 0;
      const curIsSpicy = Boolean(items[curIdx]?.spicy);
      const nobodyAnswered =
        state?.answers?.p1 === null && state?.answers?.p2 === null;

      if ((!enabled && curIsSpicy) || (enabled && nobodyAnswered && !curIsSpicy)) {
        tx.update(roomRef, {
          spicyMode: enabled,
          gameState: {
            order: createDeckIndices(items, enabled),
            step: 0,
            answers: { p1: null, p2: null },
            revealed: false,
            matched: null,
          } satisfies WhoIsMoreState,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      tx.update(roomRef, {
        spicyMode: enabled,
        gameState: {
          ...state,
          order: [
            curIdx,
            ...createDeckIndices(items, enabled).filter((idx) => idx !== curIdx),
          ],
          step: 0,
        } satisfies WhoIsMoreState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "would_you_rather") {
      const items = getWouldYouRatherItems(section);
      const state = room.gameState as WouldYouRatherState;
      const curIdx = state?.order?.[state.step ?? 0] ?? 0;
      const curIsSpicy = Boolean(items[curIdx]?.spicy);
      const nobodyAnswered =
        state?.answers?.p1 === null && state?.answers?.p2 === null;

      if ((!enabled && curIsSpicy) || (enabled && nobodyAnswered && !curIsSpicy)) {
        tx.update(roomRef, {
          spicyMode: enabled,
          gameState: {
            order: createDeckIndices(items, enabled),
            step: 0,
            answers: { p1: null, p2: null },
            revealed: false,
            matched: null,
          } satisfies WouldYouRatherState,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      tx.update(roomRef, {
        spicyMode: enabled,
        gameState: {
          ...state,
          order: [
            curIdx,
            ...createDeckIndices(items, enabled).filter((idx) => idx !== curIdx),
          ],
          step: 0,
        } satisfies WouldYouRatherState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "mind_meld") {
      const items = getMindMeldItems(section);
      const state = room.gameState as MindMeldState;
      const curIdx = state?.order?.[state.step ?? 0] ?? 0;
      const curIsSpicy = Boolean(items[curIdx]?.spicy);
      const nobodyAnswered =
        state?.answers?.p1 === null && state?.answers?.p2 === null;

      if ((!enabled && curIsSpicy) || (enabled && nobodyAnswered && !curIsSpicy)) {
        tx.update(roomRef, {
          spicyMode: enabled,
          gameState: {
            order: createDeckIndices(items, enabled),
            step: 0,
            answers: { p1: null, p2: null },
            revealed: false,
            pointAwarded: false,
          } satisfies MindMeldState,
          updatedAt: serverTimestamp(),
        });
        return;
      }

      tx.update(roomRef, {
        spicyMode: enabled,
        gameState: {
          ...state,
          order: [
            curIdx,
            ...createDeckIndices(items, enabled).filter((idx) => idx !== curIdx),
          ],
          step: 0,
        } satisfies MindMeldState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "truth_dare") {
      const truthItems = getTruthItems(section);
      const dareItems = getDareItems(section);
      const state = room.gameState as TruthDareState;
      const isTruth = state?.cardType === "truth";
      const curItem =
        state?.cardType === "truth" && state.cardIndex !== null
          ? truthItems[state.cardIndex]
          : state?.cardType === "dare" && state.cardIndex !== null
          ? dareItems[state.cardIndex]
          : null;

      if (!enabled && curItem?.spicy && state.cardType) {
        const { index, nextUsed } = pickUnusedCardIndex(
          isTruth ? truthItems : dareItems,
          isTruth ? state.usedTruth ?? [] : state.usedDare ?? [],
          false
        );
        tx.update(roomRef, {
          spicyMode: false,
          roundTimer: refreshTimerIfActive(room.roundTimer),
          gameState: {
            ...state,
            cardIndex: index,
            usedTruth: isTruth ? nextUsed : state.usedTruth ?? [],
            usedDare: !isTruth ? nextUsed : state.usedDare ?? [],
            lastAction: "تم إيقاف وضع «محرج جداً» وتبديل البطاقة",
          } satisfies TruthDareState,
          updatedAt: serverTimestamp(),
        });
        return;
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
    Boolean(currentRoom.spicyMode),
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
 * Host-only instant question/card skip synced live to Guest across all Q&A / card modes.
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
    const spicyMode = Boolean(room.spicyMode);

    if (room.mode === "who_is_more") {
      const items = getWhoIsMoreItems(section);
      const state = room.gameState as WhoIsMoreState;
      let nextOrder =
        state?.order?.length > 0
          ? state.order
          : createDeckIndices(items, spicyMode);
      let nextStep = (state?.step ?? 0) + 1;
      while (
        !spicyMode &&
        nextStep < nextOrder.length &&
        items[nextOrder[nextStep]]?.spicy
      ) {
        nextStep++;
      }
      if (nextStep >= nextOrder.length) {
        nextOrder = createDeckIndices(items, spicyMode);
        nextStep = 0;
      }
      tx.update(roomRef, {
        gameState: {
          order: nextOrder,
          step: nextStep,
          answers: { p1: null, p2: null },
          revealed: false,
          matched: null,
        } satisfies WhoIsMoreState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "would_you_rather") {
      const items = getWouldYouRatherItems(section);
      const state = room.gameState as WouldYouRatherState;
      let nextOrder =
        state?.order?.length > 0
          ? state.order
          : createDeckIndices(items, spicyMode);
      let nextStep = (state?.step ?? 0) + 1;
      while (
        !spicyMode &&
        nextStep < nextOrder.length &&
        items[nextOrder[nextStep]]?.spicy
      ) {
        nextStep++;
      }
      if (nextStep >= nextOrder.length) {
        nextOrder = createDeckIndices(items, spicyMode);
        nextStep = 0;
      }
      tx.update(roomRef, {
        gameState: {
          order: nextOrder,
          step: nextStep,
          answers: { p1: null, p2: null },
          revealed: false,
          matched: null,
        } satisfies WouldYouRatherState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "mind_meld") {
      const items = getMindMeldItems(section);
      const state = room.gameState as MindMeldState;
      let nextOrder =
        state?.order?.length > 0
          ? state.order
          : createDeckIndices(items, spicyMode);
      let nextStep = (state?.step ?? 0) + 1;
      while (
        !spicyMode &&
        nextStep < nextOrder.length &&
        items[nextOrder[nextStep]]?.spicy
      ) {
        nextStep++;
      }
      if (nextStep >= nextOrder.length) {
        nextOrder = createDeckIndices(items, spicyMode);
        nextStep = 0;
      }
      tx.update(roomRef, {
        gameState: {
          order: nextOrder,
          step: nextStep,
          answers: { p1: null, p2: null },
          revealed: false,
          pointAwarded: false,
        } satisfies MindMeldState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "truth_dare") {
      const truthItems = getTruthItems(section);
      const dareItems = getDareItems(section);
      const state = room.gameState as TruthDareState;
      const targetType: "truth" | "dare" =
        state?.cardType ?? (Math.random() < 0.5 ? "truth" : "dare");
      const isTruth = targetType === "truth";
      const { index, nextUsed } = pickUnusedCardIndex(
        isTruth ? truthItems : dareItems,
        isTruth ? state?.usedTruth ?? [] : state?.usedDare ?? [],
        spicyMode
      );
      tx.update(roomRef, {
        roundTimer: refreshTimerIfActive(room.roundTimer),
        gameState: {
          ...state,
          cardType: targetType,
          cardIndex: index,
          usedTruth: isTruth ? nextUsed : state?.usedTruth ?? [],
          usedDare: !isTruth ? nextUsed : state?.usedDare ?? [],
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
      const items = getWhoIsMoreItems(resolveRoomSection(room));
      const order = state.order?.length ? state.order : [0];
      const qIdx = order[(state.step ?? 0) % order.length] ?? 0;
      const question = items[qIdx]?.text ?? items[0].text;
      const hName = playerNames?.hostName || room.hostName || "المضيف";
      const gName = playerNames?.guestName || "الضيف";

      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "who_is_more",
          question,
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
      const items = getWouldYouRatherItems(resolveRoomSection(room));
      const order = state.order?.length ? state.order : [0];
      const qIdx = order[(state.step ?? 0) % order.length] ?? 0;
      const item = items[qIdx] ?? items[0];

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

function pickUnusedCardIndex(
  items: ReadonlyArray<{ spicy?: boolean }>,
  used: number[],
  spicyMode: boolean
): { index: number; nextUsed: number[] } {
  const eligible: number[] = [];
  const eligibleSpicy: number[] = [];

  items.forEach((item, idx) => {
    if (!spicyMode && item.spicy) return;
    if (!used.includes(idx)) {
      eligible.push(idx);
      if (item.spicy) eligibleSpicy.push(idx);
    }
  });

  if (spicyMode && eligibleSpicy.length > 0) {
    const chosen =
      eligibleSpicy[Math.floor(Math.random() * eligibleSpicy.length)];
    return { index: chosen, nextUsed: [...used, chosen] };
  }

  if (eligible.length > 0) {
    const chosen = eligible[Math.floor(Math.random() * eligible.length)];
    return { index: chosen, nextUsed: [...used, chosen] };
  }

  const allEligible: number[] = [];
  items.forEach((item, idx) => {
    if (!spicyMode && item.spicy) return;
    allEligible.push(idx);
  });
  const freshIndex =
    allEligible[Math.floor(Math.random() * allEligible.length)] ?? 0;
  return { index: freshIndex, nextUsed: [freshIndex] };
}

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
    const spicyMode = Boolean(room.spicyMode);
    const nextTimer = refreshTimerIfActive(room.roundTimer);

    if (cardType === "truth") {
      const { index, nextUsed } = pickUnusedCardIndex(
        getTruthItems(section),
        state.usedTruth ?? [],
        spicyMode
      );
      tx.update(roomRef, {
        roundTimer: nextTimer,
        gameState: {
          ...state,
          cardType: "truth",
          cardIndex: index,
          usedTruth: nextUsed,
          lastAction: null,
        } satisfies TruthDareState,
        updatedAt: serverTimestamp(),
      });
    } else {
      const { index, nextUsed } = pickUnusedCardIndex(
        getDareItems(section),
        state.usedDare ?? [],
        spicyMode
      );
      tx.update(roomRef, {
        roundTimer: nextTimer,
        gameState: {
          ...state,
          cardType: "dare",
          cardIndex: index,
          usedDare: nextUsed,
          lastAction: null,
        } satisfies TruthDareState,
        updatedAt: serverTimestamp(),
      });
    }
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
    const isTruth = state.cardType === "truth";
    const { index, nextUsed } = pickUnusedCardIndex(
      isTruth ? getTruthItems(section) : getDareItems(section),
      isTruth ? state.usedTruth ?? [] : state.usedDare ?? [],
      Boolean(room.spicyMode)
    );

    tx.update(roomRef, {
      roundTimer: refreshTimerIfActive(room.roundTimer),
      gameState: {
        ...state,
        cardIndex: index,
        usedTruth: isTruth ? nextUsed : state.usedTruth,
        usedDare: !isTruth ? nextUsed : state.usedDare,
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
        cardIndex: null,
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
      const items = getMindMeldItems(resolveRoomSection(room));
      const order = state.order?.length ? state.order : [0];
      const qIdx = order[(state.step ?? 0) % order.length] ?? 0;
      const question = items[qIdx]?.text ?? items[0].text;
      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "mind_meld",
          question,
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
