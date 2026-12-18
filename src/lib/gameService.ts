import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { getDbOrThrow } from "./firebase";
import {
  DARE_CARDS,
  MEMORY_SYMBOLS,
  MIND_MELD_QUESTIONS,
  TRUTH_CARDS,
  WHO_IS_MORE_QUESTIONS,
  WOULD_YOU_RATHER_QUESTIONS,
} from "./couplesData";
import { DEFAULT_THEME, type ThemeId } from "./themes";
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
  TruthDareState,
  WhoIsMoreState,
  WouldYouRatherState,
  XoGameState,
} from "./types";

const ROOMS_COLLECTION = "couples_rooms";
const SESSION_PREFIX = "asyilat_wizaria_session_";

/* =========================================================
   Helpers: Shuffling, Indexing & Local Session Storage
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
   Initial Game State Builders
   ========================================================= */

export function buildInitialGameState(
  mode: GameMode,
  previousXoStarter?: PlayerKey,
  previousXoRound?: number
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
        order: createShuffledIndices(WHO_IS_MORE_QUESTIONS.length),
        step: 0,
        answers: { p1: null, p2: null },
        revealed: false,
        matched: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "would_you_rather": {
      const state: WouldYouRatherState = {
        order: createShuffledIndices(WOULD_YOU_RATHER_QUESTIONS.length),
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
        order: createShuffledIndices(MIND_MELD_QUESTIONS.length),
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
   Room Creation, Joining & Realtime Subscriptions
   ========================================================= */

export async function createRoom(
  hostName: string,
  initialTheme: ThemeId = DEFAULT_THEME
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
    theme: initialTheme,
    currentTurn: "p1",
    scores: {
      p1: 0,
      p2: 0,
      matchCount: 0,
    },
    gameState: {},
    updatedAt: serverTimestamp(),
  });

  await setDoc(hostPlayerRef, {
    name: cleanName,
    role: "host",
    isReady: true,
    lastAnswer: null,
    joinedAt: serverTimestamp(),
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

/* =========================================================
   Host Navigation & Round Controls
   ========================================================= */

export async function selectGameMode(
  roomCode: string,
  mode: GameMode
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const { gameState, currentTurn } = buildInitialGameState(mode);

  await updateDoc(roomRef, {
    mode,
    currentTurn,
    gameState,
    updatedAt: serverTimestamp(),
  });
}

export async function updateRoomTheme(
  roomCode: string,
  theme: ThemeId
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await updateDoc(roomRef, {
    theme,
    updatedAt: serverTimestamp(),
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

  if (currentRoom.mode === "xo") {
    const xoState = currentRoom.gameState as XoGameState;
    const { gameState, currentTurn } = buildInitialGameState(
      "xo",
      xoState?.starter ?? "p1",
      xoState?.roundNumber ?? 1
    );
    await updateDoc(roomRef, {
      currentTurn,
      gameState,
      updatedAt: serverTimestamp(),
    });
    return;
  }

  const { gameState, currentTurn } = buildInitialGameState(currentRoom.mode);
  await updateDoc(roomRef, {
    currentTurn,
    gameState,
    updatedAt: serverTimestamp(),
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

    tx.update(roomRef, {
      scores: nextScores,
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
  pickedPlayer: PlayerKey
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

    tx.update(roomRef, {
      scores: nextScores,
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
    });
  });
}

export async function nextWhoIsMoreQuestion(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "who_is_more") return;

    const state = room.gameState as WhoIsMoreState;
    let nextOrder = state.order;
    let nextStep = state.step + 1;
    if (nextStep >= nextOrder.length) {
      nextOrder = createShuffledIndices(WHO_IS_MORE_QUESTIONS.length);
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
  });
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

    tx.update(roomRef, {
      scores: nextScores,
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
    });
  });
}

export async function nextWouldYouRatherQuestion(
  roomCode: string
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "would_you_rather") return;

    const state = room.gameState as WouldYouRatherState;
    let nextOrder = state.order;
    let nextStep = state.step + 1;
    if (nextStep >= nextOrder.length) {
      nextOrder = createShuffledIndices(WOULD_YOU_RATHER_QUESTIONS.length);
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
  });
}

/* =========================================================
   Game 4: Truth or Dare («صراحة أو تحدٍ خفيف»)
   ========================================================= */

function pickUnusedCardIndex(
  total: number,
  used: number[]
): { index: number; nextUsed: number[] } {
  const available: number[] = [];
  for (let i = 0; i < total; i++) {
    if (!used.includes(i)) available.push(i);
  }
  if (available.length === 0) {
    const freshIndex = Math.floor(Math.random() * total);
    return { index: freshIndex, nextUsed: [freshIndex] };
  }
  const chosen = available[Math.floor(Math.random() * available.length)];
  return { index: chosen, nextUsed: [...used, chosen] };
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

    const state = room.gameState as TruthDareState;
    if (cardType === "truth") {
      const { index, nextUsed } = pickUnusedCardIndex(
        TRUTH_CARDS.length,
        state.usedTruth ?? []
      );
      tx.update(roomRef, {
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
        DARE_CARDS.length,
        state.usedDare ?? []
      );
      tx.update(roomRef, {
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

    const isTruth = state.cardType === "truth";
    const { index, nextUsed } = pickUnusedCardIndex(
      isTruth ? TRUTH_CARDS.length : DARE_CARDS.length,
      isTruth ? state.usedTruth ?? [] : state.usedDare ?? []
    );

    tx.update(roomRef, {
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

    tx.update(roomRef, {
      scores: nextScores,
      currentTurn: getOtherPlayer(playerKey),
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

    // Second card flipped -> check match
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

      tx.update(roomRef, {
        scores: nextScores,
        // Keep turn on match for exciting streaks!
        currentTurn: playerKey,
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
    const bothAnswered =
      nextAnswers.p1 !== null && nextAnswers.p2 !== null;

    tx.update(roomRef, {
      gameState: {
        ...state,
        answers: nextAnswers,
        revealed: bothAnswered,
      } satisfies MindMeldState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: answer,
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

    tx.update(roomRef, {
      scores: {
        ...room.scores,
        matchCount: (room.scores.matchCount ?? 0) + 1,
      },
      gameState: {
        ...state,
        pointAwarded: true,
      } satisfies MindMeldState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function nextMindMeldQuestion(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;

    const state = room.gameState as MindMeldState;
    let nextOrder = state.order;
    let nextStep = state.step + 1;
    if (nextStep >= nextOrder.length) {
      nextOrder = createShuffledIndices(MIND_MELD_QUESTIONS.length);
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
  });
}
