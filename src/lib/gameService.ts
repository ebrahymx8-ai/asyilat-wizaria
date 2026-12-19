import {
  collection,
  deleteDoc,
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
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { getDbOrThrow } from "./firebase";
import { drawBaraSalfaWord } from "./baraSalfaData";
import { CATEGORIES_LETTERS, MEMORY_SYMBOLS } from "./couplesData";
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
  BaraSalfaAssignmentDoc,
  BaraSalfaGameState,
  BaraSalfaPhase,
  BaraSalfaRoundDoc,
  CategoriesGameState,
  CategoriesTimerDuration,
  CategoryFieldKey,
  CategorySubmission,
  ChatMessage,
  GameMode,
  GameStatePayload,
  MemoryCardItem,
  MemoryGameState,
  MindMeldState,
  PlayerDoc,
  PlayerKey,
  PlayerPresenceState,
  PlayerRole,
  RoomDoc,
  RoomPlayersState,
  RoomScores,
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
const CLIENT_ID_STORAGE_KEY = "asyilat_wizaria_client_id";
const MAX_HIGHLIGHTS = 14;
const CYCLE_RECYCLE_MESSAGE = "بدأت جولة أسئلة جديدة ✨";
const LETTERS_RECYCLE_MESSAGE = "بدأت دورة حروف جديدة ✨";

export const CATEGORY_FIELDS: CategoryFieldKey[] = [
  "human",
  "animal",
  "object",
  "plant",
  "country",
];

/* =========================================================
   Helpers: Shuffling, Arabic Letter Matching, Scores & Storage
   ========================================================= */

function createShuffledIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getOtherTwoPlayer(player: PlayerKey): "p1" | "p2" {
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

function addPlayerScore(
  scores: RoomScores,
  playerId: PlayerKey,
  delta: number
): RoomScores {
  const byPlayer: Record<string, number> = {
    p1: scores.byPlayer?.p1 ?? scores.p1 ?? 0,
    p2: scores.byPlayer?.p2 ?? scores.p2 ?? 0,
    ...(scores.byPlayer ?? {}),
  };
  byPlayer[playerId] = (byPlayer[playerId] ?? 0) + delta;

  return {
    ...scores,
    p1: byPlayer.p1 ?? scores.p1 ?? 0,
    p2: byPlayer.p2 ?? scores.p2 ?? 0,
    byPlayer,
  };
}

export function getPlayerScore(scores: RoomScores | undefined, playerId: string): number {
  if (!scores) return 0;
  if (scores.byPlayer && typeof scores.byPlayer[playerId] === "number") {
    return scores.byPlayer[playerId];
  }
  if (playerId === "p1") return scores.p1 ?? 0;
  if (playerId === "p2") return scores.p2 ?? 0;
  return 0;
}

function sortPlayersList(players: PlayerDoc[]): PlayerDoc[] {
  return [...players].sort((a, b) => {
    if (a.id === "p1" || a.role === "host") return -1;
    if (b.id === "p1" || b.role === "host") return 1;
    const aNum = Number((a.id ?? "").replace(/^p/, "")) || 999;
    const bNum = Number((b.id ?? "").replace(/^p/, "")) || 999;
    if (aNum !== bNum) return aNum - bNum;
    const aTime = a.joinedAt?.toMillis?.() ?? 0;
    const bTime = b.joinedAt?.toMillis?.() ?? 0;
    return aTime - bTime;
  });
}

function buildPlayersStateFromDocs(
  docs: Array<{ id: string; data: PlayerDoc }>
): RoomPlayersState {
  const byId: Record<string, PlayerDoc> = {};
  const rawList: PlayerDoc[] = [];

  for (const item of docs) {
    const merged: PlayerDoc = { ...item.data, id: item.id };
    byId[item.id] = merged;
    rawList.push(merged);
  }

  const list = sortPlayersList(rawList);
  return {
    list,
    p1: byId.p1 ?? null,
    p2: byId.p2 ?? null,
    byId,
  };
}

/* ---------- Arabic Letter Normalization for Categories Scoring ---------- */

function normalizeArabicText(raw: string): string {
  return raw
    .trim()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "") // strip harakat & tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

function normalizeLetterTarget(letter: string): string {
  return normalizeArabicText(letter).charAt(0);
}

function wordMatchesRoundLetter(rawWord: string, roundLetter: string): boolean {
  const clean = normalizeArabicText(rawWord);
  if (!clean) return false;
  const target = normalizeLetterTarget(roundLetter);
  if (clean.startsWith(target)) return true;
  // Allow definite article "ال" (e.g. "السعودية" for letter س)
  if (clean.startsWith("ال") && clean.length > 2 && clean.charAt(2) === target) {
    return true;
  }
  return false;
}

export function computeCategoriesAutoScores(
  letter: string,
  submissions: Record<string, CategorySubmission>
): Record<string, Record<CategoryFieldKey, number>> {
  const playerIds = Object.keys(submissions);
  const result: Record<string, Record<CategoryFieldKey, number>> = {};

  for (const pid of playerIds) {
    result[pid] = { human: 0, animal: 0, object: 0, plant: 0, country: 0 };
  }

  for (const field of CATEGORY_FIELDS) {
    const normalizedCounts: Record<string, number> = {};
    const validPerPlayer: Record<string, string | null> = {};

    for (const pid of playerIds) {
      const raw = submissions[pid]?.answers?.[field] ?? "";
      if (wordMatchesRoundLetter(raw, letter)) {
        let norm = normalizeArabicText(raw);
        if (norm.startsWith("ال") && norm.length > 2) {
          norm = norm.slice(2);
        }
        validPerPlayer[pid] = norm;
        normalizedCounts[norm] = (normalizedCounts[norm] ?? 0) + 1;
      } else {
        validPerPlayer[pid] = null;
      }
    }

    for (const pid of playerIds) {
      const norm = validPerPlayer[pid];
      if (!norm) {
        result[pid][field] = 0;
      } else {
        result[pid][field] = (normalizedCounts[norm] ?? 0) > 1 ? 5 : 10;
      }
    }
  }

  return result;
}

function pickRandomArabicLetter(
  usedLetters: string[] = [],
  previousLetter?: string | null
): { letter: string; usedLetters: string[]; recycled: boolean } {
  const usedSet = new Set(usedLetters);
  const unused = CATEGORIES_LETTERS.filter((l) => !usedSet.has(l));

  if (unused.length > 0) {
    const chosen = unused[Math.floor(Math.random() * unused.length)];
    return {
      letter: chosen,
      usedLetters: [...usedLetters, chosen],
      recycled: false,
    };
  }

  const candidates =
    CATEGORIES_LETTERS.length > 1 && previousLetter
      ? CATEGORIES_LETTERS.filter((l) => l !== previousLetter)
      : CATEGORIES_LETTERS;
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return {
    letter: chosen,
    usedLetters: [chosen],
    recycled: true,
  };
}

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const fresh =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `cid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return `cid_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function saveRoomSession(session: RoomSession): void {
  if (typeof window === "undefined") return;
  try {
    const key = `${SESSION_PREFIX}${session.roomCode}`;
    const value = JSON.stringify(session);
    window.sessionStorage.setItem(key, value);
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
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
      typeof parsed.playerKey === "string" &&
      /^p\d+$/.test(parsed.playerKey) &&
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
  previousXoStarter?: "p1" | "p2",
  previousXoRound?: number,
  spicyMode = false,
  section: SectionId = DEFAULT_SECTION
): { gameState: GameStatePayload; currentTurn: PlayerKey } {
  const safeSpicy = isSpicyAllowedForSection(section) && spicyMode;

  switch (mode) {
    case "categories": {
      const picked = pickRandomArabicLetter([], null);
      const state: CategoriesGameState = {
        letter: picked.letter,
        usedLetters: picked.usedLetters,
        roundNumber: 1,
        status: "playing",
        roundStatus: "playing",
        stoppedBy: null,
        stoppedByName: null,
        stoppedAt: null,
        stoppedAtMs: null,
        startedAt: Date.now(),
        durationSec: 60,
        submissions: {},
        pointsCommitted: false,
        cycleNotice: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "xo": {
      const starter: "p1" | "p2" = previousXoStarter
        ? getOtherTwoPlayer(previousXoStarter)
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
        safeSpicy
      );
      const state: WhoIsMoreState = {
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: null,
        answers: {},
        revealed: false,
        matched: null,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "would_you_rather": {
      const draw = drawRandomQuestionId(
        getWouldYouRatherPool(section),
        [],
        safeSpicy
      );
      const state: WouldYouRatherState = {
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: null,
        answers: {},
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
        safeSpicy
      );
      const state: MindMeldState = {
        currentQuestionId: draw.questionId,
        usedQuestionIds: draw.usedQuestionIds,
        cycleNotice: null,
        answers: {},
        revealed: false,
        pointAwarded: false,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "bara_salfa": {
      const state: BaraSalfaGameState = {
        roundNumber: 1,
      };
      return { gameState: state, currentTurn: "p1" };
    }

    case "menu":
    default:
      return { gameState: {}, currentTurn: "p1" };
  }
}

/* =========================================================
   Room Creation, Multiplayer Joining, Presence & Subscriptions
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
      byPlayer: { p1: 0 },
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
    kickedPlayerIds: [],
    kickedClientTokens: [],
    updatedAt: serverTimestamp(),
  });

  const clientId = getOrCreateClientId();
  await setDoc(hostPlayerRef, {
    id: "p1",
    name: cleanName,
    role: "host",
    clientId,
    score: 0,
    isReady: true,
    lastAnswer: null,
    presence: "online" satisfies PlayerPresenceState,
    leftAt: null,
    leftAtMs: null,
    joinedAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
  });

  const session: RoomSession = {
    roomCode,
    playerKey: "p1",
    role: "host",
    name: cleanName,
    clientId,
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

  const roomData = roomSnap.data() as RoomDoc;
  const section = resolveRoomSection(roomData);
  const clientId = getOrCreateClientId();

  // Block recently kicked client from automatically re-entering the same room session
  if (
    Array.isArray(roomData.kickedClientTokens) &&
    roomData.kickedClientTokens.includes(clientId)
  ) {
    throw new Error("تم طردك من الغرفة بواسطة المضيف ولا يمكنك العودة لنفس الجلسة.");
  }

  // Determine unique playerKey:
  // - Couples section remains 2-player (p1 & p2).
  // - Boys, Girls, Kids sections support unlimited multiplayer (p2, p3, p4, ...).
  // Skip any previously kicked playerIds so a brand-new player never inherits a kicked ID.
  const kickedIdSet = new Set<string>(roomData.kickedPlayerIds ?? []);
  let assignedKey: PlayerKey = "p2";
  if (section !== "couples") {
    const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");
    const existingSnap = await getDocs(playersCol);
    const existingIds = new Set<string>();
    existingSnap.forEach((d) => existingIds.add(d.id));

    let n = 2;
    while (existingIds.has(`p${n}`) || kickedIdSet.has(`p${n}`)) {
      n += 1;
    }
    assignedKey = `p${n}`;
  } else if (kickedIdSet.has("p2")) {
    // Allow a different (non-kicked) guest to join Couples room by clearing p2 from kickedPlayerIds
    await updateDoc(roomRef, {
      kickedPlayerIds: (roomData.kickedPlayerIds ?? []).filter((id) => id !== "p2"),
      updatedAt: serverTimestamp(),
    });
  }

  const guestPlayerRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    "players",
    assignedKey
  );

  await setDoc(guestPlayerRef, {
    id: assignedKey,
    name: cleanName,
    role: "guest",
    clientId,
    score: 0,
    isReady: true,
    lastAnswer: null,
    presence: "online" satisfies PlayerPresenceState,
    leftAt: null,
    leftAtMs: null,
    joinedAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
  });

  // Update room status & register player in scores.byPlayer
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const cur = snap.data() as RoomDoc;
    const nextByPlayer = {
      p1: cur.scores?.byPlayer?.p1 ?? cur.scores?.p1 ?? 0,
      ...(cur.scores?.byPlayer ?? {}),
      [assignedKey]: cur.scores?.byPlayer?.[assignedKey] ?? 0,
    };

    tx.update(roomRef, {
      status: "active",
      scores: {
        ...cur.scores,
        byPlayer: nextByPlayer,
      },
      updatedAt: serverTimestamp(),
    });
  });

  const session: RoomSession = {
    roomCode,
    playerKey: assignedKey,
    role: "guest",
    name: cleanName,
    clientId,
  };
  saveRoomSession(session);
  return session;
}

export async function kickPlayerFromRoom(
  roomCode: string,
  targetPlayerId: PlayerKey
): Promise<void> {
  if (!roomCode || !targetPlayerId || targetPlayerId === "p1") {
    return;
  }

  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const targetPlayerRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    "players",
    targetPlayerId
  );

  const targetSnap = await getDoc(targetPlayerRef);
  const targetClientId =
    targetSnap.exists() && typeof targetSnap.data()?.clientId === "string"
      ? (targetSnap.data().clientId as string)
      : null;

  // 1. Delete kicked player's active records (players, mesh call participant, bara salfa card)
  await Promise.allSettled([
    deleteDoc(targetPlayerRef),
    deleteDoc(
      doc(db, ROOMS_COLLECTION, roomCode, "callParticipants", targetPlayerId)
    ),
    deleteDoc(
      doc(
        db,
        ROOMS_COLLECTION,
        roomCode,
        BARA_SALFA_ASSIGNMENTS_COLLECTION,
        targetPlayerId
      )
    ),
  ]);

  // 2. Read remaining active players so round completion thresholds update immediately
  const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");
  const remainingSnap = await getDocs(playersCol);
  const remainingIds: string[] = [];
  remainingSnap.forEach((d) => {
    if (d.id !== targetPlayerId) {
      remainingIds.push(d.id);
    }
  });
  remainingIds.sort((a, b) => {
    const na = Number.parseInt(a.replace(/\D/g, ""), 10) || 0;
    const nb = Number.parseInt(b.replace(/\D/g, ""), 10) || 0;
    return na - nb;
  });

  let checkBaraSalfaVotes = false;

  // 3. Transactionally record kick & prevent any active game from hanging
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;

    const kickedPlayerIds = Array.from(
      new Set([...(room.kickedPlayerIds ?? []), targetPlayerId])
    );
    const kickedClientTokens = targetClientId
      ? Array.from(new Set([...(room.kickedClientTokens ?? []), targetClientId]))
      : (room.kickedClientTokens ?? []);

    const nextStatus = remainingIds.length < 2 ? "waiting" : room.status;
    let nextTurn = room.currentTurn;
    let nextGameState: GameStatePayload = room.gameState;
    let nextScores = room.scores;

    if (nextTurn === targetPlayerId) {
      nextTurn = remainingIds[0] ?? "p1";
    }

    if (remainingIds.length >= 2) {
      if (room.mode === "who_is_more") {
        const state = room.gameState as WhoIsMoreState;
        if (!state.revealed) {
          const answers = { ...(state.answers ?? {}) };
          delete answers[targetPlayerId];
          const allRemainingAnswered = remainingIds.every((id) =>
            Boolean(answers[id])
          );
          if (allRemainingAnswered) {
            const vals = remainingIds.map((id) => answers[id]).filter(Boolean);
            const matched = vals.length >= 2 && vals.every((v) => v === vals[0]);
            if (matched) {
              nextScores = {
                ...nextScores,
                matchCount: (nextScores.matchCount ?? 0) + 1,
              };
            }
            nextGameState = {
              ...state,
              answers,
              revealed: true,
              matched,
            } satisfies WhoIsMoreState;
          } else {
            nextGameState = { ...state, answers } satisfies WhoIsMoreState;
          }
        }
      } else if (room.mode === "would_you_rather") {
        const state = room.gameState as WouldYouRatherState;
        if (!state.revealed) {
          const answers = { ...(state.answers ?? {}) };
          delete answers[targetPlayerId];
          const allRemainingAnswered = remainingIds.every((id) =>
            Boolean(answers[id])
          );
          if (allRemainingAnswered) {
            const vals = remainingIds.map((id) => answers[id]).filter(Boolean);
            const matched = vals.length >= 2 && vals.every((v) => v === vals[0]);
            if (matched) {
              nextScores = {
                ...nextScores,
                matchCount: (nextScores.matchCount ?? 0) + 1,
              };
            }
            nextGameState = {
              ...state,
              answers,
              revealed: true,
              matched,
            } satisfies WouldYouRatherState;
          } else {
            nextGameState = { ...state, answers } satisfies WouldYouRatherState;
          }
        }
      } else if (room.mode === "mind_meld") {
        const state = room.gameState as MindMeldState;
        if (!state.revealed) {
          const answers = { ...(state.answers ?? {}) };
          delete answers[targetPlayerId];
          const allRemainingAnswered = remainingIds.every(
            (id) =>
              typeof answers[id] === "string" &&
              (answers[id] as string).trim().length > 0
          );
          nextGameState = {
            ...state,
            answers,
            revealed: allRemainingAnswered,
          } satisfies MindMeldState;
        }
      } else if (room.mode === "categories") {
        const state = room.gameState as CategoriesGameState;
        const curStatus = state.roundStatus ?? state.status;
        if (curStatus === "playing") {
          const subs = state.submissions ?? {};
          const allRemainingSubmitted = remainingIds.every((id) =>
            Boolean(subs[id])
          );
          if (allRemainingSubmitted) {
            const scoredFields = computeCategoriesAutoScores(state.letter, subs);
            nextGameState = {
              ...state,
              status: "reviewing",
              roundStatus: "reviewing",
              scoredFields,
              pointsCommitted: false,
            } satisfies CategoriesGameState;
          }
        }
      } else if (room.mode === "bara_salfa") {
        checkBaraSalfaVotes = true;
      }
    }

    tx.update(roomRef, {
      status: nextStatus,
      currentTurn: nextTurn,
      scores: nextScores,
      gameState: nextGameState,
      kickedPlayerIds,
      kickedClientTokens,
      updatedAt: serverTimestamp(),
    });
  });

  // 4. If Bara Salfa is in voting phase, remove kicked player's vote & auto-reveal if all remaining voted
  if (checkBaraSalfaVotes && remainingIds.length >= 2) {
    const roundRef = doc(
      db,
      ROOMS_COLLECTION,
      roomCode,
      BARA_SALFA_ROUND_COLLECTION,
      BARA_SALFA_CURRENT_DOC
    );
    let shouldReveal = false;
    await runTransaction(db, async (tx) => {
      const rSnap = await tx.get(roundRef);
      if (!rSnap.exists()) return;
      const rData = rSnap.data() as BaraSalfaRoundDoc;
      if (rData.phase !== "voting") return;

      const nextVotes = { ...(rData.votes ?? {}) };
      delete nextVotes[targetPlayerId];
      const allRemainingVoted = remainingIds.every((id) =>
        Boolean(nextVotes[id])
      );
      if (allRemainingVoted) {
        shouldReveal = true;
      }
      tx.update(roundRef, {
        votes: nextVotes,
        updatedAt: serverTimestamp(),
      });
    });

    if (shouldReveal) {
      await revealBaraSalfaResult(roomCode);
    }
  }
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
  onData: (players: RoomPlayersState) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getDbOrThrow();
  const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");

  return onSnapshot(
    playersCol,
    (snapshot) => {
      const docs: Array<{ id: string; data: PlayerDoc }> = [];
      snapshot.forEach((docSnap) => {
        docs.push({ id: docSnap.id, data: docSnap.data() as PlayerDoc });
      });
      onData(buildPlayersStateFromDocs(docs));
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
  // Use updateDoc (not setDoc merge) so a kicked player's deleted doc is NEVER resurrected!
  await updateDoc(playerRef, {
    lastSeen: serverTimestamp(),
    presence: "online" satisfies PlayerPresenceState,
    leftAt: null,
    leftAtMs: null,
  });
}

export async function updatePlayerPresence(
  roomCode: string,
  playerKey: PlayerKey,
  presence: PlayerPresenceState
): Promise<void> {
  if (!roomCode || !playerKey) return;
  const db = getDbOrThrow();
  const playerRef = doc(db, ROOMS_COLLECTION, roomCode, "players", playerKey);
  if (presence === "online") {
    await updateDoc(playerRef, {
      presence: "online",
      lastSeen: serverTimestamp(),
      leftAt: null,
      leftAtMs: null,
    });
  } else {
    await updateDoc(playerRef, {
      presence,
      leftAt: serverTimestamp(),
      leftAtMs: Date.now(),
    });
  }
}

/**
 * Best-effort keepalive Firestore REST PATCH for pagehide / beforeunload
 * so closing the browser tab or app still updates `presence` reliably.
 */
export function sendPresenceKeepaliveBeacon(
  roomCode: string,
  playerKey: PlayerKey,
  presence: "away" | "left"
): void {
  if (typeof window === "undefined" || !roomCode || !playerKey) return;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!projectId || !apiKey) return;

  const nowMs = Date.now();
  const url =
    `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}` +
    `/databases/(default)/documents/${ROOMS_COLLECTION}/${encodeURIComponent(roomCode)}` +
    `/players/${encodeURIComponent(playerKey)}` +
    `?updateMask.fieldPaths=presence&updateMask.fieldPaths=leftAtMs&key=${encodeURIComponent(apiKey)}`;

  const payload = JSON.stringify({
    fields: {
      presence: { stringValue: presence },
      leftAtMs: { integerValue: String(nowMs) },
    },
  });

  try {
    void fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // Ignore network abort on unload
    });
  } catch {
    // Ignore
  }
}

/**
 * Ensures no active game round stalls when a player permanently leaves the room
 * (whether via explicit Exit or tab close), recalculating completion thresholds
 * across all remaining active players (`presence !== "left"`).
 */
export async function reconcileActiveGameOnPlayerLeave(
  roomCode: string,
  departedPlayerId: PlayerKey
): Promise<void> {
  if (!roomCode || !departedPlayerId) return;
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");
  const playersSnap = await getDocs(playersCol);

  const activeIds: string[] = [];
  playersSnap.forEach((d) => {
    const p = d.data() as PlayerDoc;
    if (d.id !== departedPlayerId && p.presence !== "left") {
      activeIds.push(d.id);
    }
  });
  activeIds.sort((a, b) => {
    const na = Number.parseInt(a.replace(/\D/g, ""), 10) || 0;
    const nb = Number.parseInt(b.replace(/\D/g, ""), 10) || 0;
    return na - nb;
  });

  if (activeIds.length < 2) return;

  let checkBaraSalfaVotes = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;

    let nextTurn = room.currentTurn;
    let nextGameState: GameStatePayload = room.gameState;
    let nextScores = room.scores;
    let changed = false;

    if (nextTurn === departedPlayerId) {
      nextTurn = activeIds[0] ?? "p1";
      changed = true;
    }

    if (room.mode === "who_is_more") {
      const state = room.gameState as WhoIsMoreState;
      if (!state.revealed) {
        const answers = state.answers ?? {};
        const allActiveAnswered = activeIds.every((id) => Boolean(answers[id]));
        if (allActiveAnswered) {
          const vals = activeIds.map((id) => answers[id]).filter(Boolean);
          const matched = vals.length >= 2 && vals.every((v) => v === vals[0]);
          if (matched) {
            nextScores = {
              ...nextScores,
              matchCount: (nextScores.matchCount ?? 0) + 1,
            };
          }
          nextGameState = {
            ...state,
            revealed: true,
            matched,
          } satisfies WhoIsMoreState;
          changed = true;
        }
      }
    } else if (room.mode === "would_you_rather") {
      const state = room.gameState as WouldYouRatherState;
      if (!state.revealed) {
        const answers = state.answers ?? {};
        const allActiveAnswered = activeIds.every((id) => Boolean(answers[id]));
        if (allActiveAnswered) {
          const vals = activeIds.map((id) => answers[id]).filter(Boolean);
          const matched = vals.length >= 2 && vals.every((v) => v === vals[0]);
          if (matched) {
            nextScores = {
              ...nextScores,
              matchCount: (nextScores.matchCount ?? 0) + 1,
            };
          }
          nextGameState = {
            ...state,
            revealed: true,
            matched,
          } satisfies WouldYouRatherState;
          changed = true;
        }
      }
    } else if (room.mode === "mind_meld") {
      const state = room.gameState as MindMeldState;
      if (!state.revealed) {
        const answers = state.answers ?? {};
        const allActiveAnswered = activeIds.every(
          (id) =>
            typeof answers[id] === "string" &&
            (answers[id] as string).trim().length > 0
        );
        if (allActiveAnswered) {
          nextGameState = {
            ...state,
            revealed: true,
          } satisfies MindMeldState;
          changed = true;
        }
      }
    } else if (room.mode === "categories") {
      const state = room.gameState as CategoriesGameState;
      const curStatus = state.roundStatus ?? state.status;
      if (curStatus === "playing") {
        const subs = state.submissions ?? {};
        const allActiveSubmitted = activeIds.every((id) => Boolean(subs[id]));
        if (allActiveSubmitted) {
          const scoredFields = computeCategoriesAutoScores(state.letter, subs);
          nextGameState = {
            ...state,
            status: "reviewing",
            roundStatus: "reviewing",
            scoredFields,
            pointsCommitted: false,
          } satisfies CategoriesGameState;
          changed = true;
        }
      }
    } else if (room.mode === "bara_salfa") {
      checkBaraSalfaVotes = true;
    }

    if (changed) {
      tx.update(roomRef, {
        currentTurn: nextTurn,
        scores: nextScores,
        gameState: nextGameState,
        updatedAt: serverTimestamp(),
      });
    }
  });

  if (checkBaraSalfaVotes) {
    const roundRef = doc(
      db,
      ROOMS_COLLECTION,
      roomCode,
      BARA_SALFA_ROUND_COLLECTION,
      BARA_SALFA_CURRENT_DOC
    );
    const rSnap = await getDoc(roundRef);
    if (rSnap.exists()) {
      const rData = rSnap.data() as BaraSalfaRoundDoc;
      if (rData.phase === "voting") {
        const votes = rData.votes ?? {};
        const allActiveVoted = activeIds.every((id) => Boolean(votes[id]));
        if (allActiveVoted) {
          await revealBaraSalfaResult(roomCode);
        }
      }
    }
  }
}

export async function leaveRoomGracefully(
  roomCode: string,
  playerKey: PlayerKey
): Promise<void> {
  if (!roomCode || !playerKey) return;
  const db = getDbOrThrow();

  await Promise.allSettled([
    updatePlayerPresence(roomCode, playerKey, "left"),
    deleteDoc(doc(db, ROOMS_COLLECTION, roomCode, "callParticipants", playerKey)),
  ]);

  try {
    await reconcileActiveGameOnPlayerLeave(roomCode, playerKey);
  } catch {
    // Ignore transient race on leave
  }
}

export async function resyncRoomSnapshot(roomCode: string): Promise<{
  room: RoomDoc | null;
  players: RoomPlayersState;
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

  const docs: Array<{ id: string; data: PlayerDoc }> = [];
  playersSnap.forEach((docSnap) => {
    docs.push({ id: docSnap.id, data: docSnap.data() as PlayerDoc });
  });

  return {
    room: roomSnap.exists() ? (roomSnap.data() as RoomDoc) : null,
    players: buildPlayersStateFromDocs(docs),
  };
}

/* =========================================================
   Host Navigation, Section, Spicy, Timer, Summary & Skip
   ========================================================= */

export async function selectGameMode(
  roomCode: string,
  mode: GameMode
): Promise<void> {
  if (mode === "bara_salfa") {
    await startBaraSalfaRound(roomCode);
    return;
  }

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

  let shouldRedeployBaraSalfa = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const spicyMode =
      isSpicyAllowedForSection(nextSection) && Boolean(room.spicyMode);

    // If switching to couples while inside categories, return cleanly to menu
    if (nextSection === "couples" && room.mode === "categories") {
      tx.update(roomRef, {
        section: nextSection,
        spicyMode,
        mode: "menu",
        gameState: {},
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (room.mode === "bara_salfa") {
      shouldRedeployBaraSalfa = true;
      tx.update(roomRef, {
        section: nextSection,
        spicyMode,
        updatedAt: serverTimestamp(),
      });
      return;
    }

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

  if (shouldRedeployBaraSalfa) {
    await startBaraSalfaRound(roomCode, { sectionOverride: nextSection });
  }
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
        Object.values(state?.answers ?? {}).every((v) => !v);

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
            answers: {},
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
        Object.values(state?.answers ?? {}).every((v) => !v);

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
            answers: {},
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
        Object.values(state?.answers ?? {}).every((v) => !v);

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
            answers: {},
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

  if (currentRoom.mode === "categories") {
    await startNextCategoriesRound(roomCode);
    return;
  }

  if (currentRoom.mode === "bara_salfa") {
    await startBaraSalfaRound(roomCode);
    return;
  }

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

export async function skipCurrentQuestionAsHost(
  roomCode: string
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  const preSnap = await getDoc(roomRef);
  if (preSnap.exists()) {
    const preRoom = preSnap.data() as RoomDoc;
    if (preRoom.mode === "bara_salfa") {
      await startBaraSalfaRound(roomCode, { keepRoundNumber: true });
      return;
    }
  }

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    const section = resolveRoomSection(room);
    const spicyMode =
      isSpicyAllowedForSection(section) && Boolean(room.spicyMode);

    if (room.mode === "categories") {
      const state = room.gameState as CategoriesGameState;
      const picked = pickRandomArabicLetter(
        state?.usedLetters ?? [],
        state?.letter
      );
      tx.update(roomRef, {
        gameState: {
          letter: picked.letter,
          usedLetters: picked.usedLetters,
          roundNumber: state?.roundNumber ?? 1,
          status: "playing",
          roundStatus: "playing",
          stoppedBy: null,
          stoppedByName: null,
          stoppedAt: null,
          stoppedAtMs: null,
          startedAt: Date.now(),
          durationSec: state?.durationSec ?? 60,
          submissions: {},
          pointsCommitted: false,
          cycleNotice: picked.recycled ? LETTERS_RECYCLE_MESSAGE : null,
        } satisfies CategoriesGameState,
        updatedAt: serverTimestamp(),
      });
      return;
    }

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
          answers: {},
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
          answers: {},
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
          answers: {},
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
   NEW Group Game: Categories («إنسان - حيوان - جماد - نبات - بلاد»)
   ========================================================= */

function sanitizeCategoryAnswers(
  answers: Record<CategoryFieldKey, string>
): Record<CategoryFieldKey, string> {
  return {
    human: (answers.human ?? "").trim().slice(0, 32),
    animal: (answers.animal ?? "").trim().slice(0, 32),
    object: (answers.object ?? "").trim().slice(0, 32),
    plant: (answers.plant ?? "").trim().slice(0, 32),
    country: (answers.country ?? "").trim().slice(0, 32),
  };
}

/**
 * Atomic "STOP / انتهيت" action when a player completes all 5 non-empty categories.
 * Uses a Firestore transaction checking `roundStatus === "playing"` so two players
 * clicking simultaneously never overwrite each other's `stoppedBy`.
 */
export async function stopCategoriesRound(
  roomCode: string,
  playerId: PlayerKey,
  playerName: string,
  answers: Record<CategoryFieldKey, string>
): Promise<{ stoppedFirst: boolean }> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  let stoppedFirst = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (curStatus === "finished" || state.pointsCommitted) return;

    const cleanAnswers = sanitizeCategoryAnswers(answers);
    const existingSub = state.submissions?.[playerId];
    const mergedAnswers: Record<CategoryFieldKey, string> = {
      human: cleanAnswers.human || existingSub?.answers?.human || "",
      animal: cleanAnswers.animal || existingSub?.answers?.animal || "",
      object: cleanAnswers.object || existingSub?.answers?.object || "",
      plant: cleanAnswers.plant || existingSub?.answers?.plant || "",
      country: cleanAnswers.country || existingSub?.answers?.country || "",
    };

    const nextSubmissions: Record<string, CategorySubmission> = {
      ...(state.submissions ?? {}),
      [playerId]: {
        playerId,
        playerName,
        answers: mergedAnswers,
        submittedAt: Date.now(),
      },
    };

    if (curStatus === "playing") {
      stoppedFirst = true;
      tx.update(roomRef, {
        gameState: {
          ...state,
          status: "ended",
          roundStatus: "ended",
          stoppedBy: playerId,
          stoppedByName: playerName,
          stoppedAt: serverTimestamp() as unknown as CategoriesGameState["stoppedAt"],
          stoppedAtMs: Date.now(),
          submissions: nextSubmissions,
          pointsCommitted: false,
        },
        updatedAt: serverTimestamp(),
      });
      return;
    }

    // Round was already stopped a moment ago by someone else — preserve their `stoppedBy`,
    // and cleanly save our answers without dropping any field!
    const nextScored =
      curStatus === "reviewing"
        ? computeCategoriesAutoScores(state.letter, nextSubmissions)
        : state.scoredFields;

    tx.update(roomRef, {
      gameState: {
        ...state,
        submissions: nextSubmissions,
        ...(nextScored ? { scoredFields: nextScored } : {}),
      },
      updatedAt: serverTimestamp(),
    });
  });

  return { stoppedFirst };
}

/**
 * Triggered when the optional countdown timer reaches 0.
 * Moves roundStatus from "playing" -> "ended" so all clients freeze & auto-save their live drafts.
 */
export async function stopCategoriesRoundByTimer(
  roomCode: string
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (curStatus !== "playing") return;

    tx.update(roomRef, {
      gameState: {
        ...state,
        status: "ended",
        roundStatus: "ended",
        stoppedBy: "timer",
        stoppedByName: "انتهاء الوقت",
        stoppedAt: serverTimestamp() as unknown as CategoriesGameState["stoppedAt"],
        stoppedAtMs: Date.now(),
        pointsCommitted: false,
      },
      updatedAt: serverTimestamp(),
    });
  });
}

/**
 * Automatically invoked by every other player the instant `roundStatus` switches to `"ended"`.
 * Captures whatever partial or complete answers exist in their local input state without erasing filled fields.
 */
export async function saveCategoriesDraftOnEnd(
  roomCode: string,
  playerId: PlayerKey,
  playerName: string,
  answers: Record<CategoryFieldKey, string>
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (
      state.pointsCommitted ||
      (curStatus !== "ended" && curStatus !== "reviewing")
    ) {
      return;
    }

    const cleanAnswers = sanitizeCategoryAnswers(answers);
    const existing = state.submissions?.[playerId];
    const mergedAnswers: Record<CategoryFieldKey, string> = {
      human: cleanAnswers.human || existing?.answers?.human || "",
      animal: cleanAnswers.animal || existing?.answers?.animal || "",
      object: cleanAnswers.object || existing?.answers?.object || "",
      plant: cleanAnswers.plant || existing?.answers?.plant || "",
      country: cleanAnswers.country || existing?.answers?.country || "",
    };

    const nextSubmissions: Record<string, CategorySubmission> = {
      ...(state.submissions ?? {}),
      [playerId]: {
        playerId,
        playerName,
        answers: mergedAnswers,
        submittedAt: existing?.submittedAt ?? Date.now(),
      },
    };

    const nextScored =
      curStatus === "reviewing"
        ? computeCategoriesAutoScores(state.letter, nextSubmissions)
        : state.scoredFields;

    tx.update(roomRef, {
      gameState: {
        ...state,
        submissions: nextSubmissions,
        ...(nextScored ? { scoredFields: nextScored } : {}),
      },
      updatedAt: serverTimestamp(),
    });
  });
}

/**
 * Transitions a stopped round (`roundStatus === "ended"`) into `"reviewing"`
 * after the short capture grace window (1.5s), scoring only written & valid fields.
 */
export async function finalizeCategoriesReviewAfterStop(
  roomCode: string
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (curStatus !== "ended") return;

    const scoredFields = computeCategoriesAutoScores(
      state.letter,
      state.submissions ?? {}
    );

    tx.update(roomRef, {
      gameState: {
        ...state,
        status: "reviewing",
        roundStatus: "reviewing",
        scoredFields,
        pointsCommitted: false,
      } satisfies CategoriesGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function submitCategoriesAnswers(
  roomCode: string,
  playerId: PlayerKey,
  playerName: string,
  answers: Record<CategoryFieldKey, string>,
  expectedPlayerCount: number
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (curStatus !== "playing") return;

    const cleanAnswers = sanitizeCategoryAnswers(answers);
    const nextSubmissions: Record<string, CategorySubmission> = {
      ...(state.submissions ?? {}),
      [playerId]: {
        playerId,
        playerName,
        answers: cleanAnswers,
        submittedAt: Date.now(),
      },
    };

    const targetCount = Math.max(2, expectedPlayerCount);
    const allSubmitted = Object.keys(nextSubmissions).length >= targetCount;

    if (allSubmitted) {
      const scoredFields = computeCategoriesAutoScores(
        state.letter,
        nextSubmissions
      );
      tx.update(roomRef, {
        gameState: {
          ...state,
          status: "reviewing",
          roundStatus: "reviewing",
          submissions: nextSubmissions,
          scoredFields,
          pointsCommitted: false,
        } satisfies CategoriesGameState,
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(roomRef, {
        gameState: {
          ...state,
          submissions: nextSubmissions,
        } satisfies CategoriesGameState,
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function finishCategoriesRoundForReview(
  roomCode: string,
  stopperName = "المضيف",
  stopperId: PlayerKey = "p1"
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (curStatus !== "playing") return;

    tx.update(roomRef, {
      gameState: {
        ...state,
        status: "ended",
        roundStatus: "ended",
        stoppedBy: stopperId,
        stoppedByName: stopperName,
        stoppedAt: serverTimestamp() as unknown as CategoriesGameState["stoppedAt"],
        stoppedAtMs: Date.now(),
        pointsCommitted: false,
      },
      updatedAt: serverTimestamp(),
    });
  });
}

export async function setCategoriesFieldScore(
  roomCode: string,
  targetPlayerId: string,
  field: CategoryFieldKey,
  points: 0 | 5 | 10
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const curStatus = state.roundStatus ?? state.status;
    if (curStatus !== "reviewing" || state.pointsCommitted) return;

    const baseScored =
      state.scoredFields ??
      computeCategoriesAutoScores(state.letter, state.submissions ?? {});

    const nextScored: Record<string, Record<CategoryFieldKey, number>> = {
      ...baseScored,
      [targetPlayerId]: {
        human: baseScored[targetPlayerId]?.human ?? 0,
        animal: baseScored[targetPlayerId]?.animal ?? 0,
        object: baseScored[targetPlayerId]?.object ?? 0,
        plant: baseScored[targetPlayerId]?.plant ?? 0,
        country: baseScored[targetPlayerId]?.country ?? 0,
        [field]: points,
      },
    };

    tx.update(roomRef, {
      gameState: {
        ...state,
        scoredFields: nextScored,
      } satisfies CategoriesGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function commitCategoriesScores(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    if (state.pointsCommitted) return;

    const scoredFields =
      state.scoredFields ??
      computeCategoriesAutoScores(state.letter, state.submissions ?? {});

    let nextScores = { ...room.scores };
    for (const [pid, fieldScores] of Object.entries(scoredFields)) {
      const total = CATEGORY_FIELDS.reduce(
        (sum, f) => sum + (fieldScores[f] ?? 0),
        0
      );
      if (total > 0) {
        nextScores = addPlayerScore(nextScores, pid, total);
      }
    }

    const stats = getSafeSessionStats(room.sessionStats);

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: {
        ...stats,
        totalRounds: stats.totalRounds + 1,
      } satisfies SessionStats,
      gameState: {
        ...state,
        status: "finished",
        roundStatus: "finished",
        scoredFields,
        pointsCommitted: true,
      } satisfies CategoriesGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function setCategoriesTimerDuration(
  roomCode: string,
  durationSec: CategoriesTimerDuration
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;
    const state = room.gameState as CategoriesGameState;

    tx.update(roomRef, {
      gameState: {
        ...state,
        durationSec,
        startedAt: Date.now(),
      } satisfies CategoriesGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function startNextCategoriesRound(
  roomCode: string
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "categories") return;

    const state = room.gameState as CategoriesGameState;
    const picked = pickRandomArabicLetter(
      state?.usedLetters ?? [],
      state?.letter
    );

    tx.update(roomRef, {
      gameState: {
        letter: picked.letter,
        usedLetters: picked.usedLetters,
        roundNumber: (state?.roundNumber ?? 0) + 1,
        status: "playing",
        roundStatus: "playing",
        stoppedBy: null,
        stoppedByName: null,
        stoppedAt: null,
        stoppedAtMs: null,
        startedAt: Date.now(),
        durationSec: state?.durationSec ?? 60,
        submissions: {},
        pointsCommitted: false,
        cycleNotice: picked.recycled ? LETTERS_RECYCLE_MESSAGE : null,
      } satisfies CategoriesGameState,
      updatedAt: serverTimestamp(),
    });
  });
}

/* =========================================================
   Game 1: XO (Tic-Tac-Toe Realtime — 2-Player)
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

function evaluateXoWinner(board: Array<"p1" | "p2" | null>): {
  winner: "p1" | "p2" | "draw" | null;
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
  if (playerKey !== "p1" && playerKey !== "p2") return;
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
    let nextScores = { ...room.scores };
    if (winner === "p1" || winner === "p2") {
      nextScores = addPlayerScore(nextScores, winner, 1);
    }

    const stats = getSafeSessionStats(room.sessionStats);
    const nextStats: SessionStats = winner
      ? { ...stats, totalRounds: stats.totalRounds + 1 }
      : stats;

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: nextStats,
      currentTurn: winner ? room.currentTurn : getOtherTwoPlayer(playerKey),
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
   Game 2: Who Is More Likely («مين أكثر؟» — 2 or N Players)
   ========================================================= */

export async function submitWhoIsMoreAnswer(
  roomCode: string,
  playerKey: PlayerKey,
  pickedPlayer: PlayerKey,
  options?: {
    expectedPlayers?: number;
    playerNamesById?: Record<string, string>;
  }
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
    if (state.revealed || state.answers?.[playerKey]) return;

    const nextAnswers: Record<string, string | null> = {
      ...(state.answers ?? {}),
      [playerKey]: pickedPlayer,
    };

    const answeredValues = Object.values(nextAnswers).filter(
      (v): v is string => Boolean(v)
    );
    const expectedCount = Math.max(2, options?.expectedPlayers ?? 2);
    const allAnswered = answeredValues.length >= expectedCount;
    const allMatched =
      allAnswered &&
      answeredValues.length >= 2 &&
      answeredValues.every((v) => v === answeredValues[0]);

    const nextScores = { ...room.scores };
    if (allAnswered && allMatched) {
      nextScores.matchCount = (nextScores.matchCount ?? 0) + 1;
    }

    let nextStats = getSafeSessionStats(room.sessionStats);
    if (allAnswered) {
      const pool = getWhoIsMorePool(resolveRoomSection(room));
      const legacyIdx =
        state.order && typeof state.step === "number"
          ? state.order[state.step % state.order.length]
          : null;
      const qItem = findQuestionById(pool, state.currentQuestionId, legacyIdx);
      const nameOf = (id: string | null | undefined) =>
        (id && options?.playerNamesById?.[id]) ||
        (id === "p1" ? room.hostName || "المضيف" : "الضيف");

      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "who_is_more",
          question: qItem.text,
          p1Answer: nameOf(nextAnswers.p1),
          p2Answer: nameOf(nextAnswers.p2 ?? answeredValues[1]),
          matched: Boolean(allMatched),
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
        revealed: allAnswered,
        matched: allAnswered ? allMatched : null,
      } satisfies WhoIsMoreState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: pickedPlayer,
      lastSeen: serverTimestamp(),
    });
  });
}

export async function revealWhoIsMoreNow(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "who_is_more") return;
    const state = room.gameState as WhoIsMoreState;
    if (state.revealed) return;

    const answeredValues = Object.values(state.answers ?? {}).filter(
      (v): v is string => Boolean(v)
    );
    const matched =
      answeredValues.length >= 2 &&
      answeredValues.every((v) => v === answeredValues[0]);

    const nextScores = { ...room.scores };
    if (matched) {
      nextScores.matchCount = (nextScores.matchCount ?? 0) + 1;
    }

    tx.update(roomRef, {
      scores: nextScores,
      gameState: {
        ...state,
        revealed: true,
        matched,
      } satisfies WhoIsMoreState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function nextWhoIsMoreQuestion(roomCode: string): Promise<void> {
  await skipCurrentQuestionAsHost(roomCode);
}

/* =========================================================
   Game 3: Would You Rather («وش تختار؟» — 2 or N Players)
   ========================================================= */

export async function submitWouldYouRatherAnswer(
  roomCode: string,
  playerKey: PlayerKey,
  choice: "A" | "B",
  expectedPlayers = 2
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
    if (state.revealed || state.answers?.[playerKey]) return;

    const nextAnswers: Record<string, "A" | "B" | null> = {
      ...(state.answers ?? {}),
      [playerKey]: choice,
    };

    const answeredValues = Object.values(nextAnswers).filter(
      (v): v is "A" | "B" => v === "A" || v === "B"
    );
    const targetCount = Math.max(2, expectedPlayers);
    const allAnswered = answeredValues.length >= targetCount;
    const matched =
      allAnswered &&
      answeredValues.length >= 2 &&
      answeredValues.every((v) => v === answeredValues[0]);

    const nextScores = { ...room.scores };
    if (allAnswered && matched) {
      nextScores.matchCount = (nextScores.matchCount ?? 0) + 1;
    }

    let nextStats = getSafeSessionStats(room.sessionStats);
    if (allAnswered) {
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
          p2Answer:
            (nextAnswers.p2 ?? answeredValues[1]) === "A"
              ? item.optionA
              : item.optionB,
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
        revealed: allAnswered,
        matched: allAnswered ? matched : null,
      } satisfies WouldYouRatherState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: choice,
      lastSeen: serverTimestamp(),
    });
  });
}

export async function revealWouldYouRatherNow(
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
    if (state.revealed) return;

    const answeredValues = Object.values(state.answers ?? {}).filter(
      (v): v is "A" | "B" => v === "A" || v === "B"
    );
    const matched =
      answeredValues.length >= 2 &&
      answeredValues.every((v) => v === answeredValues[0]);

    const nextScores = { ...room.scores };
    if (matched) {
      nextScores.matchCount = (nextScores.matchCount ?? 0) + 1;
    }

    tx.update(roomRef, {
      scores: nextScores,
      gameState: {
        ...state,
        revealed: true,
        matched,
      } satisfies WouldYouRatherState,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function nextWouldYouRatherQuestion(
  roomCode: string
): Promise<void> {
  await skipCurrentQuestionAsHost(roomCode);
}

/* =========================================================
   Game 4: Truth or Dare («صراحة أو تحدٍ» — 2 or N Players)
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
    const remaining = state.skipsRemaining?.[playerKey] ?? 2;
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
          ...(state.skipsRemaining ?? {}),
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
  playerKey: PlayerKey,
  orderedPlayerIds: string[] = ["p1", "p2"]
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

    const nextScores = addPlayerScore(room.scores, playerKey, 1);
    const stats = getSafeSessionStats(room.sessionStats);

    const roster = orderedPlayerIds.length > 0 ? orderedPlayerIds : ["p1", "p2"];
    const curIdx = roster.indexOf(playerKey);
    const nextTurn = roster[(curIdx + 1) % roster.length] ?? "p1";

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: {
        ...stats,
        totalRounds: stats.totalRounds + 1,
      } satisfies SessionStats,
      currentTurn: nextTurn,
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
   Game 5: Memory Match («ذاكرة سريعة» 4x4 — 2-Player)
   ========================================================= */

export async function flipMemoryCard(
  roomCode: string,
  playerKey: PlayerKey,
  cardIndex: number
): Promise<{ isMismatch: boolean }> {
  if (playerKey !== "p1" && playerKey !== "p2") return { isMismatch: false };
  const actor: "p1" | "p2" = playerKey;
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
      const nextCards: MemoryCardItem[] = state.cards.map((c, idx) =>
        idx === firstIdx || idx === secondIdx
          ? { ...c, matchedBy: actor }
          : c
      );
      const nextPairScores = {
        ...state.pairScores,
        [actor]: (state.pairScores[actor] ?? 0) + 1,
      };
      const nextScores = addPlayerScore(room.scores, actor, 1);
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
      currentTurn: getOtherTwoPlayer(room.currentTurn),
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
   Game 6: Mind Meld («تخمين الإجابة» — 2 or N Players)
   ========================================================= */

export async function submitMindMeldAnswer(
  roomCode: string,
  playerKey: PlayerKey,
  rawAnswer: string,
  expectedPlayers = 2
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
    if (state.revealed || state.answers?.[playerKey]) return;

    const nextAnswers: Record<string, string | null> = {
      ...(state.answers ?? {}),
      [playerKey]: answer,
    };
    const submittedCount = Object.values(nextAnswers).filter(
      (v) => typeof v === "string" && v.trim().length > 0
    ).length;
    const allAnswered = submittedCount >= Math.max(2, expectedPlayers);

    let nextStats = getSafeSessionStats(room.sessionStats);
    if (allAnswered) {
      const pool = getMindMeldPool(resolveRoomSection(room));
      const legacyIdx =
        state.order && typeof state.step === "number"
          ? state.order[state.step % state.order.length]
          : null;
      const qItem = findQuestionById(pool, state.currentQuestionId, legacyIdx);
      const nonEmpty = Object.values(nextAnswers).filter(
        (v): v is string => typeof v === "string" && v.length > 0
      );

      nextStats = {
        totalRounds: nextStats.totalRounds + 1,
        compatibilityRounds: nextStats.compatibilityRounds + 1,
        highlights: appendHighlight(nextStats.highlights, {
          game: "mind_meld",
          question: qItem.text,
          p1Answer: nextAnswers.p1 ?? nonEmpty[0] ?? "",
          p2Answer: nextAnswers.p2 ?? nonEmpty[1] ?? "",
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
        revealed: allAnswered,
      } satisfies MindMeldState,
      updatedAt: serverTimestamp(),
    });

    tx.update(playerRef, {
      lastAnswer: answer,
      lastSeen: serverTimestamp(),
    });
  });
}

export async function revealMindMeldNow(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roomRef);
    if (!snap.exists()) return;
    const room = snap.data() as RoomDoc;
    if (room.mode !== "mind_meld") return;
    const state = room.gameState as MindMeldState;
    if (state.revealed) return;

    tx.update(roomRef, {
      gameState: {
        ...state,
        revealed: true,
      } satisfies MindMeldState,
      updatedAt: serverTimestamp(),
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
    senderName:
      senderName.trim() || (senderRole === "host" ? "المضيف" : "الضيف"),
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

/* =========================================================
   Game 8: «برا السالفة» (Out of the Loop — Secret Per-Player Assignments)
   ========================================================= */

const BARA_SALFA_ROUND_COLLECTION = "baraSalfaRound";
const BARA_SALFA_ASSIGNMENTS_COLLECTION = "baraSalfaAssignments";
const BARA_SALFA_SECRET_COLLECTION = "baraSalfaSecret";
const BARA_SALFA_CURRENT_DOC = "current";

interface BaraSalfaSecretDoc {
  roundNumber: number;
  outOfLoopId: string;
  word: string;
  wordId: string;
}

export async function startBaraSalfaRound(
  roomCode: string,
  options?: {
    keepRoundNumber?: boolean;
    sectionOverride?: SectionId;
  }
): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const playersCol = collection(db, ROOMS_COLLECTION, roomCode, "players");
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );
  const secretRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_SECRET_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  const [roomSnap, playersSnap, roundSnap, secretSnap] = await Promise.all([
    getDoc(roomRef),
    getDocs(playersCol),
    getDoc(roundRef),
    getDoc(secretRef),
  ]);

  if (!roomSnap.exists()) return;
  const room = roomSnap.data() as RoomDoc;
  const section = options?.sectionOverride ?? resolveRoomSection(room);

  const playerIds: string[] = [];
  playersSnap.forEach((pDoc) => {
    playerIds.push(pDoc.id);
  });
  if (playerIds.length === 0) {
    playerIds.push("p1", "p2");
  }
  playerIds.sort((a, b) => {
    const na = Number.parseInt(a.replace(/\D/g, ""), 10) || 0;
    const nb = Number.parseInt(b.replace(/\D/g, ""), 10) || 0;
    return na - nb;
  });

  const prevRound = roundSnap.exists()
    ? (roundSnap.data() as BaraSalfaRoundDoc)
    : null;
  const prevSecret = secretSnap.exists()
    ? (secretSnap.data() as BaraSalfaSecretDoc)
    : null;

  const isSameSectionAsPrev = !options?.sectionOverride;
  const prevUsedIds = isSameSectionAsPrev ? (prevRound?.usedWordIds ?? []) : [];
  const draw = drawBaraSalfaWord(
    section,
    prevUsedIds,
    prevSecret?.wordId ?? null
  );

  // Pick random "Out of the Loop" player (avoid repeating exact same impostor back-to-back when 3+ players)
  let impostorCandidates = playerIds;
  if (playerIds.length >= 3 && prevSecret?.outOfLoopId) {
    const filtered = playerIds.filter((id) => id !== prevSecret.outOfLoopId);
    if (filtered.length > 0) {
      impostorCandidates = filtered;
    }
  }
  const outOfLoopId =
    impostorCandidates[Math.floor(Math.random() * impostorCandidates.length)];

  const nextRoundNumber = options?.keepRoundNumber
    ? Math.max(1, prevRound?.roundNumber ?? 1)
    : (prevRound?.roundNumber ?? 0) + 1;
  const timerSec: TimerDuration = prevRound?.timerSec ?? 30;

  const batch = writeBatch(db);

  // Write completely isolated per-player secret assignment docs
  for (const pid of playerIds) {
    const isOutOfLoop = pid === outOfLoopId;
    const assignRef = doc(
      db,
      ROOMS_COLLECTION,
      roomCode,
      BARA_SALFA_ASSIGNMENTS_COLLECTION,
      pid
    );
    batch.set(assignRef, {
      roundNumber: nextRoundNumber,
      isOutOfLoop,
      word: isOutOfLoop ? null : draw.item.word,
      category: draw.item.category,
      updatedAt: serverTimestamp(),
    });
  }

  // Store secret solution separately (never subscribed to by clients during active phases)
  batch.set(secretRef, {
    roundNumber: nextRoundNumber,
    outOfLoopId,
    word: draw.item.word,
    wordId: draw.item.id,
    updatedAt: serverTimestamp(),
  });

  // Store public round state without leaking the secret word or impostor identity
  batch.set(roundRef, {
    roundNumber: nextRoundNumber,
    phase: "reveal",
    category: draw.item.category,
    timerSec,
    timerStartedAtMs: null,
    votes: {},
    accusedPlayerId: null,
    revealedOutOfLoopId: null,
    revealedWord: null,
    caught: null,
    usedWordIds: draw.usedWordIds,
    cycleNotice: draw.recycled ? "بدأت جولة كلمات جديدة ✨" : null,
    pointsAwarded: false,
    updatedAt: serverTimestamp(),
  });

  // Update main room doc
  batch.update(roomRef, {
    mode: "bara_salfa",
    currentTurn: "p1",
    gameState: { roundNumber: nextRoundNumber } satisfies BaraSalfaGameState,
    summaryOpen: false,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}

export function subscribeToBaraSalfaRound(
  roomCode: string,
  onData: (round: BaraSalfaRoundDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getDbOrThrow();
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  return onSnapshot(
    roundRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as BaraSalfaRoundDoc);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeToMyBaraSalfaAssignment(
  roomCode: string,
  playerId: PlayerKey,
  onData: (assignment: BaraSalfaAssignmentDoc | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const db = getDbOrThrow();
  const assignRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ASSIGNMENTS_COLLECTION,
    playerId
  );

  return onSnapshot(
    assignRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as BaraSalfaAssignmentDoc);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function setBaraSalfaPhase(
  roomCode: string,
  nextPhase: Exclude<BaraSalfaPhase, "result">
): Promise<void> {
  const db = getDbOrThrow();
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roundRef);
    if (!snap.exists()) return;
    const round = snap.data() as BaraSalfaRoundDoc;
    const startTimer = nextPhase === "discussion" && round.timerSec > 0;

    tx.update(roundRef, {
      phase: nextPhase,
      timerStartedAtMs: startTimer ? Date.now() : null,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function setBaraSalfaTimerDuration(
  roomCode: string,
  timerSec: TimerDuration
): Promise<void> {
  const db = getDbOrThrow();
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roundRef);
    if (!snap.exists()) return;
    const round = snap.data() as BaraSalfaRoundDoc;
    const shouldRun = round.phase === "discussion" && timerSec > 0;

    tx.update(roundRef, {
      timerSec,
      timerStartedAtMs: shouldRun ? Date.now() : null,
      updatedAt: serverTimestamp(),
    });
  });
}

export async function restartBaraSalfaTimer(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roundRef);
    if (!snap.exists()) return;
    const round = snap.data() as BaraSalfaRoundDoc;
    if (round.timerSec <= 0) return;

    tx.update(roundRef, {
      timerStartedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
  });
}

export async function revealBaraSalfaResult(roomCode: string): Promise<void> {
  const db = getDbOrThrow();
  const roomRef = doc(db, ROOMS_COLLECTION, roomCode);
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );
  const secretRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_SECRET_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  await runTransaction(db, async (tx) => {
    const [roomSnap, roundSnap, secretSnap] = await Promise.all([
      tx.get(roomRef),
      tx.get(roundRef),
      tx.get(secretRef),
    ]);

    if (!roomSnap.exists() || !roundSnap.exists() || !secretSnap.exists()) {
      return;
    }

    const room = roomSnap.data() as RoomDoc;
    const round = roundSnap.data() as BaraSalfaRoundDoc;
    const secret = secretSnap.data() as BaraSalfaSecretDoc;

    if (round.phase === "result") return;

    const votes = round.votes ?? {};
    const tally: Record<string, number> = {};
    Object.values(votes).forEach((suspectId) => {
      if (!suspectId) return;
      tally[suspectId] = (tally[suspectId] ?? 0) + 1;
    });

    let topVotes = 0;
    let topSuspects: string[] = [];
    Object.entries(tally).forEach(([pid, count]) => {
      if (count > topVotes) {
        topVotes = count;
        topSuspects = [pid];
      } else if (count === topVotes && count > 0) {
        topSuspects.push(pid);
      }
    });

    const accusedPlayerId =
      topSuspects.length === 1 ? topSuspects[0] : null;
    const caught =
      accusedPlayerId !== null && accusedPlayerId === secret.outOfLoopId;

    let nextScores = room.scores;
    if (!round.pointsAwarded) {
      if (caught) {
        Object.entries(votes).forEach(([voterId, suspectId]) => {
          if (suspectId === secret.outOfLoopId) {
            nextScores = addPlayerScore(nextScores, voterId, 1);
          }
        });
      } else if (secret.outOfLoopId) {
        nextScores = addPlayerScore(nextScores, secret.outOfLoopId, 2);
      }
    }

    const stats = getSafeSessionStats(room.sessionStats);

    tx.update(roundRef, {
      phase: "result",
      accusedPlayerId,
      revealedOutOfLoopId: secret.outOfLoopId,
      revealedWord: secret.word,
      caught,
      timerStartedAtMs: null,
      pointsAwarded: true,
      updatedAt: serverTimestamp(),
    });

    tx.update(roomRef, {
      scores: nextScores,
      sessionStats: {
        ...stats,
        totalRounds: stats.totalRounds + 1,
      },
      updatedAt: serverTimestamp(),
    });
  });
}

export async function submitBaraSalfaVote(
  roomCode: string,
  voterId: PlayerKey,
  suspectId: PlayerKey,
  expectedPlayersCount: number
): Promise<void> {
  const db = getDbOrThrow();
  const roundRef = doc(
    db,
    ROOMS_COLLECTION,
    roomCode,
    BARA_SALFA_ROUND_COLLECTION,
    BARA_SALFA_CURRENT_DOC
  );

  let shouldAutoReveal = false;

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(roundRef);
    if (!snap.exists()) return;
    const round = snap.data() as BaraSalfaRoundDoc;
    if (round.phase !== "voting") return;

    const nextVotes: Record<string, string> = {
      ...(round.votes ?? {}),
      [voterId]: suspectId,
    };

    const targetVotes = Math.max(2, expectedPlayersCount);
    if (Object.keys(nextVotes).length >= targetVotes) {
      shouldAutoReveal = true;
    }

    tx.update(roundRef, {
      votes: nextVotes,
      updatedAt: serverTimestamp(),
    });
  });

  if (shouldAutoReveal) {
    await revealBaraSalfaResult(roomCode);
  }
}
