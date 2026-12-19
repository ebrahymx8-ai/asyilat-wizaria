import type { Timestamp } from "firebase/firestore";
import type { SectionId } from "./sections";

export type PlayerKey = "p1" | "p2";
export type PlayerRole = "host" | "guest";
export type RoomStatus = "waiting" | "active";

export type GameMode =
  | "menu"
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
}

export type TimerDuration = 0 | 15 | 30 | 60;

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

export interface PlayerDoc {
  name: string;
  role: PlayerRole;
  isReady: boolean;
  lastAnswer: string | null;
  joinedAt: Timestamp | null;
  lastSeen?: Timestamp | null;
}

/* ---------- Individual Game States ---------- */

export interface XoGameState {
  board: Array<PlayerKey | null>;
  winner: PlayerKey | "draw" | null;
  winningLine: number[] | null;
  roundNumber: number;
  starter: PlayerKey;
}

export interface WhoIsMoreState {
  currentQuestionId?: string;
  usedQuestionIds?: string[];
  cycleNotice?: string | null;
  /** Legacy fields kept optional for backward compatibility */
  order?: number[];
  step?: number;
  answers: {
    p1: PlayerKey | null;
    p2: PlayerKey | null;
  };
  revealed: boolean;
  matched: boolean | null;
}

export interface WouldYouRatherState {
  currentQuestionId?: string;
  usedQuestionIds?: string[];
  cycleNotice?: string | null;
  order?: number[];
  step?: number;
  answers: {
    p1: "A" | "B" | null;
    p2: "A" | "B" | null;
  };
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
  skipsRemaining: {
    p1: number;
    p2: number;
  };
  completedCount: number;
  lastAction: string | null;
}

export interface MemoryCardItem {
  id: number;
  symbolId: string;
  matchedBy: PlayerKey | null;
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
  answers: {
    p1: string | null;
    p2: string | null;
  };
  revealed: boolean;
  pointAwarded: boolean;
}

export type GameStatePayload =
  | Record<string, never>
  | XoGameState
  | WhoIsMoreState
  | WouldYouRatherState
  | TruthDareState
  | MemoryGameState
  | MindMeldState;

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
  updatedAt: Timestamp | null;
}

export interface RoomSession {
  roomCode: string;
  playerKey: PlayerKey;
  role: PlayerRole;
  name: string;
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
