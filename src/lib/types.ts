import type { Timestamp } from "firebase/firestore";
import type { SectionId } from "./sections";

export type PlayerKey = string; // "p1" (host), "p2", "p3", ...
export type PlayerRole = "host" | "guest";
export type RoomStatus = "waiting" | "active";

export type GameMode =
  | "menu"
  | "bara_salfa"
  | "categories"
  | "xo"
  | "who_is_more"
  | "would_you_rather"
  | "truth_dare"
  | "memory"
  | "mind_meld";

export interface RoomScores {
  p1: number;
  p2: number;
  matchCount: number;
  /** Per-player score map for multiplayer rooms (p1, p2, p3, ...) */
  byPlayer?: Record<string, number>;
}

export type TimerDuration = 0 | 15 | 30 | 60;
export type CategoriesTimerDuration = 0 | 30 | 60 | 90;

export interface RoundTimerState {
  durationSec: TimerDuration;
  startedAtMs: number | null;
}

export interface SharedHighlight {
  game: "who_is_more" | "would_you_rather" | "mind_meld";
  question: string;
  p1Answer: string;
  p2Answer: string;
  matched: boolean;
  createdAt: number;
}

export interface SessionStats {
  totalRounds: number;
  compatibilityRounds: number;
  highlights: SharedHighlight[];
}

export type PlayerPresenceState = "online" | "away" | "left";

export interface PlayerDoc {
  id?: string;
  name: string;
  role: PlayerRole;
  clientId?: string;
  score?: number;
  isReady: boolean;
  lastAnswer: string | null;
  joinedAt: Timestamp | null;
  lastSeen?: Timestamp | null;
  presence?: PlayerPresenceState;
  leftAt?: Timestamp | null;
  leftAtMs?: number | null;
}

export interface RoomPlayersState {
  list: PlayerDoc[];
  p1: PlayerDoc | null;
  p2: PlayerDoc | null;
  byId: Record<string, PlayerDoc>;
}

/* ---------- Individual Game States ---------- */

export interface XoGameState {
  board: Array<"p1" | "p2" | null>;
  winner: "p1" | "p2" | "draw" | null;
  winningLine: number[] | null;
  roundNumber: number;
  starter: "p1" | "p2";
}

export interface WhoIsMoreState {
  currentQuestionId?: string;
  usedQuestionIds?: string[];
  cycleNotice?: string | null;
  order?: number[];
  step?: number;
  answers: Record<string, string | null>;
  revealed: boolean;
  matched: boolean | null;
}

export interface WouldYouRatherState {
  currentQuestionId?: string;
  usedQuestionIds?: string[];
  cycleNotice?: string | null;
  order?: number[];
  step?: number;
  answers: Record<string, "A" | "B" | null>;
  revealed: boolean;
  matched: boolean | null;
}

export interface TruthDareState {
  cardType: "truth" | "dare" | null;
  currentQuestionId?: string | null;
  usedQuestionIds?: string[];
  cycleNotice?: string | null;
  cardIndex?: number | null;
  usedTruth?: number[];
  usedDare?: number[];
  skipsRemaining: Record<string, number>;
  completedCount: number;
  lastAction: string | null;
}

export interface MemoryCardItem {
  id: number;
  symbolId: string;
  matchedBy: "p1" | "p2" | null;
}

export interface MemoryGameState {
  cards: MemoryCardItem[];
  flippedIndices: number[];
  locked: boolean;
  pairScores: {
    p1: number;
    p2: number;
  };
  finished: boolean;
}

export interface MindMeldState {
  currentQuestionId?: string;
  usedQuestionIds?: string[];
  cycleNotice?: string | null;
  order?: number[];
  step?: number;
  answers: Record<string, string | null>;
  revealed: boolean;
  pointAwarded: boolean;
}

export type CategoryFieldKey =
  | "human"
  | "animal"
  | "object"
  | "plant"
  | "country";

export interface CategorySubmission {
  playerId: string;
  playerName: string;
  answers: Record<CategoryFieldKey, string>;
  submittedAt: number;
}

export type CategoriesRoundStatus =
  | "playing"
  | "ended"
  | "reviewing"
  | "finished";

export interface CategoriesGameState {
  letter: string;
  usedLetters: string[];
  roundNumber: number;
  status: CategoriesRoundStatus;
  /** Explicit round lifecycle status ("playing" | "ended" | "reviewing" | "finished") */
  roundStatus?: CategoriesRoundStatus;
  stoppedBy?: string | null;
  stoppedByName?: string | null;
  stoppedAt?: Timestamp | null;
  stoppedAtMs?: number | null;
  startedAt: number;
  durationSec: CategoriesTimerDuration;
  submissions: Record<string, CategorySubmission>;
  scoredFields?: Record<string, Record<CategoryFieldKey, number>>;
  pointsCommitted?: boolean;
  cycleNotice?: string | null;
}

export type BaraSalfaPhase = "reveal" | "discussion" | "voting" | "result";

export interface BaraSalfaAssignmentDoc {
  roundNumber: number;
  isOutOfLoop: boolean;
  word: string | null;
  category: string;
  updatedAt: Timestamp | null;
}

export interface BaraSalfaRoundDoc {
  roundNumber: number;
  phase: BaraSalfaPhase;
  category: string;
  timerSec: TimerDuration;
  timerStartedAtMs: number | null;
  votes: Record<string, string>;
  accusedPlayerId: string | null;
  revealedOutOfLoopId: string | null;
  revealedWord: string | null;
  caught: boolean | null;
  usedWordIds: string[];
  cycleNotice: string | null;
  pointsAwarded: boolean;
  updatedAt: Timestamp | null;
}

export interface BaraSalfaGameState {
  roundNumber: number;
}

export type GameStatePayload =
  | Record<string, never>
  | XoGameState
  | WhoIsMoreState
  | WouldYouRatherState
  | TruthDareState
  | MemoryGameState
  | MindMeldState
  | CategoriesGameState
  | BaraSalfaGameState;

export interface RoomDoc {
  hostName: string;
  guestCode: string;
  status: RoomStatus;
  mode: GameMode;
  section?: SectionId;
  /** Legacy field preserved for backward compatibility with older rooms */
  theme?: string;
  spicyMode?: boolean;
  currentTurn: PlayerKey;
  scores: RoomScores;
  gameState: GameStatePayload;
  roundTimer?: RoundTimerState;
  sessionStats?: SessionStats;
  summaryOpen?: boolean;
  kickedPlayerIds?: string[];
  kickedClientTokens?: string[];
  updatedAt: Timestamp | null;
}

export interface RoomSession {
  roomCode: string;
  /** Unique player document ID in couples_rooms/{roomCode}/players/{playerKey} (p1, p2, p3, ...) */
  playerKey: PlayerKey;
  role: PlayerRole;
  name: string;
  clientId?: string;
}

export interface ChatMessage {
  id: string;
  senderRole: PlayerRole;
  senderName: string;
  text: string;
  createdAt: Timestamp | null;
}

export type VoiceCallStatus = "idle" | "ringing" | "connected" | "ended";
export type CallType = "voice" | "video";

export interface VoiceCallSignalSdp {
  type: RTCSdpType;
  sdp: string;
}

export interface VoiceCallDoc {
  callId: string | null;
  callType?: CallType | null;
  status: VoiceCallStatus;
  callerRole: PlayerRole | null;
  callerName: string | null;
  offer: VoiceCallSignalSdp | null;
  answer: VoiceCallSignalSdp | null;
  updatedAt: Timestamp | null;
}

export interface CallParticipantDoc {
  peerId: PlayerKey;
  name: string;
  callType: CallType;
  sessionId: string;
  joinedAt: number;
  updatedAt: Timestamp | null;
}

export interface CallPairSignalDoc {
  pairKey: string;
  offererId: PlayerKey;
  answererId: PlayerKey;
  negotiationId: string;
  callType: CallType;
  offer: VoiceCallSignalSdp | null;
  answer: VoiceCallSignalSdp | null;
  updatedAt: Timestamp | null;
}
