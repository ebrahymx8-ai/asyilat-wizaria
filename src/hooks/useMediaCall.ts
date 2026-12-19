"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { getDbOrThrow, isFirebaseConfigured } from "@/lib/firebase";
import type { SectionId } from "@/lib/sections";
import type {
  CallPairSignalDoc,
  CallParticipantDoc,
  CallType,
  PlayerKey,
  PlayerRole,
  VoiceCallDoc,
} from "@/lib/types";

const ROOMS_COLLECTION = "couples_rooms";
const VOICE_CALL_COLLECTION = "voiceCall";
const VOICE_CALL_DOC_ID = "current";
const CALL_PARTICIPANTS_COLLECTION = "callParticipants";
const CALL_PEERS_COLLECTION = "callPeers";
const PARTICIPANT_STALE_MS = 90_000;
const PARTICIPANT_HEARTBEAT_MS = 20_000;

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    {
      urls: [
        "stun:stun.l.google.com:19302",
        "stun:stun1.l.google.com:19302",
      ],
    },
  ],
  iceCandidatePoolSize: 6,
};

export type UiCallState =
  | "idle"
  | "calling"
  | "incoming"
  | "connecting"
  | "connected";

export type FacingMode = "user" | "environment";

export interface RemoteCallPeer {
  peerId: string;
  name: string;
  stream: MediaStream | null;
  connectionState: RTCPeerConnectionState | "connecting";
}

interface UseMediaCallParams {
  roomCode: string;
  section: SectionId;
  myPeerId: PlayerKey;
  myRole: PlayerRole;
  myName: string;
  enabled: boolean;
}

interface MeshPeerEntry {
  peerId: string;
  name: string;
  remoteSessionId: string;
  negotiationId: string;
  pairKey: string;
  isOfferer: boolean;
  pc: RTCPeerConnection;
  rawRemoteStream: MediaStream;
  publishedStream: MediaStream | null;
  connectionState: RTCPeerConnectionState | "connecting";
  remoteDescSet: boolean;
  answerSent: boolean;
  pendingIce: RTCIceCandidateInit[];
  addedCandidateIds: Set<string>;
  pairDocUnsub: Unsubscribe | null;
  candUnsub: Unsubscribe | null;
  closing: boolean;
}

function buildPairKey(a: string, b: string): {
  pairKey: string;
  offererId: string;
  answererId: string;
} {
  const [offererId, answererId] = [a, b].sort();
  return {
    pairKey: `${offererId}_${answererId}`,
    offererId,
    answererId,
  };
}

function isParticipantFresh(participant: CallParticipantDoc): boolean {
  if (!participant.peerId || !participant.sessionId) return false;
  if (!participant.updatedAt || typeof participant.updatedAt.toMillis !== "function") {
    return true;
  }
  return Date.now() - participant.updatedAt.toMillis() <= PARTICIPANT_STALE_MS;
}

function mapMediaErrorToArabic(err: unknown, callType: CallType): string {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "المكالمات الصوتية والمرئية تتطلب فتح التطبيق عبر اتصال آمن (HTTPS) أو localhost.";
  }

  const isVideo = callType === "video";

  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name: string }).name);
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return isVideo
        ? "تم رفض إذن الكاميرا أو الميكروفون. اسمح للمتصفح بالوصول إليهما من إعدادات الموقع ثم حاول مجدداً."
        : "تم رفض إذن الميكروفون. اسمح للمتصفح بالوصول إلى الميكروفون من إعدادات الموقع ثم حاول مجدداً.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return isVideo
        ? "لم يتم العثور على كاميرا أو ميكروفون متصل بهذا الجهاز."
        : "لم يتم العثور على ميكروفون متصل بهذا الجهاز.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return isVideo
        ? "الكاميرا أو الميكروفون مستخدم حالياً من تطبيق آخر، أغلقه وحاول مجدداً."
        : "الميكروفون مستخدم حالياً من تطبيق آخر، أغلقه وحاول مجدداً.";
    }
    if (name === "OverconstrainedError") {
      return "تعذر فتح الكاميرا بالإعدادات المطلوبة على هذا الجهاز.";
    }
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "تعذر بدء المكالمة. تأكد من اتصال الإنترنت وأذونات الكاميرا والمايك.";
}

export function useMediaCall({
  roomCode,
  section,
  myPeerId,
  myRole,
  myName,
  enabled,
}: UseMediaCallParams) {
  const isMeshMode = section !== "couples";

  const [callState, setCallState] = useState<UiCallState>("idle");
  const [callType, setCallType] = useState<CallType>("voice");
  const [incomingCallerName, setIncomingCallerName] = useState<string>("");
  const [isMuted, setIsMuted] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [facingMode, setFacingMode] = useState<FacingMode>("user");
  const [switchingCamera, setSwitchingCamera] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Stateful streams so PiP minimize/expand and multi-peer grids never lose tracks
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remotePeers, setRemotePeers] = useState<RemoteCallPeer[]>([]);

  // Shared refs
  const localStreamRef = useRef<MediaStream | null>(null);
  const callStateRef = useRef<UiCallState>("idle");
  const callTypeRef = useRef<CallType>("voice");
  const isCameraOffRef = useRef(false);
  const myNameRef = useRef(myName);
  const myPeerIdRef = useRef(myPeerId);
  const isMeshModeRef = useRef(isMeshMode);

  // Legacy 2-player (Couples) refs
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const candidatesUnsubRef = useRef<Unsubscribe | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const addedCandidateIdsRef = useRef<Set<string>>(new Set());
  const activeCallIdRef = useRef<string | null>(null);
  const remoteDescSetRef = useRef(false);
  const latestCallDocRef = useRef<VoiceCallDoc | null>(null);

  // Group Mesh WebRTC refs (boys, girls, kids)
  const meshPeersRef = useRef<Map<string, MeshPeerEntry>>(new Map());
  const meshSessionIdRef = useRef<string | null>(null);
  const meshInCallRef = useRef(false);
  const latestMeshParticipantsRef = useRef<CallParticipantDoc[]>([]);
  const dismissedMeshRosterSigRef = useRef<string | null>(null);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    callTypeRef.current = callType;
  }, [callType]);

  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

  useEffect(() => {
    myNameRef.current = myName;
  }, [myName]);

  useEffect(() => {
    myPeerIdRef.current = myPeerId;
  }, [myPeerId]);

  useEffect(() => {
    isMeshModeRef.current = isMeshMode;
  }, [isMeshMode]);

  const getCallDocRef = useCallback(() => {
    const db = getDbOrThrow();
    return doc(
      db,
      ROOMS_COLLECTION,
      roomCode,
      VOICE_CALL_COLLECTION,
      VOICE_CALL_DOC_ID
    );
  }, [roomCode]);

  const getParticipantDocRef = useCallback(
    (peerId: string) => {
      const db = getDbOrThrow();
      return doc(
        db,
        ROOMS_COLLECTION,
        roomCode,
        CALL_PARTICIPANTS_COLLECTION,
        peerId
      );
    },
    [roomCode]
  );

  const getPairDocRef = useCallback(
    (pairKey: string) => {
      const db = getDbOrThrow();
      return doc(db, ROOMS_COLLECTION, roomCode, CALL_PEERS_COLLECTION, pairKey);
    },
    [roomCode]
  );

  const syncMeshRemotePeersUI = useCallback(() => {
    const peers: RemoteCallPeer[] = [];
    let anyConnected = false;
    let anyConnecting = false;

    meshPeersRef.current.forEach((entry) => {
      if (entry.closing) return;
      peers.push({
        peerId: entry.peerId,
        name: entry.name,
        stream: entry.publishedStream,
        connectionState: entry.connectionState,
      });
      if (entry.connectionState === "connected") {
        anyConnected = true;
      } else if (
        entry.connectionState === "connecting" ||
        entry.connectionState === "new"
      ) {
        anyConnecting = true;
      }
    });

    peers.sort((a, b) => a.peerId.localeCompare(b.peerId));
    setRemotePeers(peers);
    setRemoteStream(peers[0]?.stream ?? null);

    if (meshInCallRef.current) {
      if (anyConnected) {
        setCallState("connected");
      } else if (peers.length > 0 && anyConnecting) {
        setCallState((prev) => (prev === "connected" ? "connected" : "connecting"));
      } else {
        setCallState("calling");
      }
    }
  }, []);

  const clearPairSignalDocs = useCallback(
    async (pairKey: string, deleteMainDoc: boolean) => {
      if (!roomCode || !isFirebaseConfigured) return;
      try {
        const db = getDbOrThrow();
        const offererCol = collection(
          db,
          ROOMS_COLLECTION,
          roomCode,
          CALL_PEERS_COLLECTION,
          pairKey,
          "offererCandidates"
        );
        const answererCol = collection(
          db,
          ROOMS_COLLECTION,
          roomCode,
          CALL_PEERS_COLLECTION,
          pairKey,
          "answererCandidates"
        );

        const [offererSnap, answererSnap] = await Promise.all([
          getDocs(offererCol),
          getDocs(answererCol),
        ]);

        const batch = writeBatch(db);
        let count = 0;
        offererSnap.forEach((d) => {
          batch.delete(d.ref);
          count++;
        });
        answererSnap.forEach((d) => {
          batch.delete(d.ref);
          count++;
        });
        if (deleteMainDoc) {
          batch.delete(getPairDocRef(pairKey));
          count++;
        }
        if (count > 0) {
          await batch.commit();
        }
      } catch {
        // Ignore cleanup errors on non-existent docs/subcollections
      }
    },
    [roomCode, getPairDocRef]
  );

  const closeSingleMeshPeer = useCallback(
    (peerId: string, syncUi = true) => {
      const entry = meshPeersRef.current.get(peerId);
      if (!entry) return;
      entry.closing = true;
      meshPeersRef.current.delete(peerId);

      if (entry.pairDocUnsub) {
        entry.pairDocUnsub();
        entry.pairDocUnsub = null;
      }
      if (entry.candUnsub) {
        entry.candUnsub();
        entry.candUnsub = null;
      }

      try {
        entry.pc.ontrack = null;
        entry.pc.onicecandidate = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // Ignore close errors
      }

      entry.rawRemoteStream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      });

      if (syncUi) {
        syncMeshRemotePeersUI();
      }
    },
    [syncMeshRemotePeersUI]
  );

  const clearCandidatesSubcollections = useCallback(async () => {
    if (!roomCode || !isFirebaseConfigured) return;
    try {
      const db = getDbOrThrow();
      const callerCol = collection(
        db,
        ROOMS_COLLECTION,
        roomCode,
        VOICE_CALL_COLLECTION,
        VOICE_CALL_DOC_ID,
        "callerCandidates"
      );
      const calleeCol = collection(
        db,
        ROOMS_COLLECTION,
        roomCode,
        VOICE_CALL_COLLECTION,
        VOICE_CALL_DOC_ID,
        "calleeCandidates"
      );

      const [callerSnap, calleeSnap] = await Promise.all([
        getDocs(callerCol),
        getDocs(calleeCol),
      ]);

      const batch = writeBatch(db);
      let count = 0;
      callerSnap.forEach((d) => {
        batch.delete(d.ref);
        count++;
      });
      calleeSnap.forEach((d) => {
        batch.delete(d.ref);
        count++;
      });

      if (count > 0) {
        await batch.commit();
      }
    } catch {
      // Ignore cleanup errors on already-empty subcollections
    }
  }, [roomCode]);

  const teardownLocalResources = useCallback(() => {
    // 1. Legacy 2-player cleanup
    if (candidatesUnsubRef.current) {
      candidatesUnsubRef.current();
      candidatesUnsubRef.current = null;
    }

    if (pcRef.current) {
      try {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore close errors
      }
      pcRef.current = null;
    }

    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      });
      remoteStreamRef.current = null;
    }

    // 2. Mesh peers cleanup (close all local peer connections without harming other participants' connections to each other)
    const activePeerIds = Array.from(meshPeersRef.current.keys());
    activePeerIds.forEach((peerId) => {
      closeSingleMeshPeer(peerId, false);
    });
    meshPeersRef.current.clear();
    meshInCallRef.current = false;
    meshSessionIdRef.current = null;

    // 3. Stop local media tracks
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore
        }
      });
      localStreamRef.current = null;
    }

    setLocalStream(null);
    setRemoteStream(null);
    setRemotePeers([]);

    pendingIceRef.current = [];
    addedCandidateIdsRef.current.clear();
    remoteDescSetRef.current = false;
    activeCallIdRef.current = null;
    setIsMuted(false);
    setIsCameraOff(false);
    setFacingMode("user");
    setDurationSec(0);
    setIncomingCallerName("");
    setCallState("idle");
  }, [closeSingleMeshPeer]);

  const flushPendingIceCandidates = useCallback(async () => {
    const pc = pcRef.current;
    if (!pc || !remoteDescSetRef.current) return;
    const queued = [...pendingIceRef.current];
    pendingIceRef.current = [];
    for (const cand of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore malformed/stale candidate
      }
    }
  }, []);

  const flushMeshPendingIce = useCallback(async (entry: MeshPeerEntry) => {
    if (entry.closing || !entry.remoteDescSet) return;
    const queued = [...entry.pendingIce];
    entry.pendingIce = [];
    for (const cand of queued) {
      if (entry.closing) break;
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidate
      }
    }
  }, []);

  const requestMediaStream = useCallback(
    async (type: CallType, mode: FacingMode = "user"): Promise<MediaStream> => {
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        throw new Error(
          "المتصفح لا يدعم المكالمات أو أن الرابط غير آمن (HTTPS)."
        );
      }

      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      };

      if (type === "video") {
        return navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: {
            facingMode: mode,
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });
      }

      return navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false,
      });
    },
    []
  );

  /* =====================================================================
     GROUP MESH WEBRTC PEER CONNECTION MANAGER (boys, girls, kids)
     ===================================================================== */
  const connectToMeshParticipant = useCallback(
    async (remote: CallParticipantDoc) => {
      const localStreamNow = localStreamRef.current;
      const mySessionId = meshSessionIdRef.current;
      const selfId = myPeerIdRef.current;

      if (
        !meshInCallRef.current ||
        !localStreamNow ||
        !mySessionId ||
        !roomCode ||
        !isFirebaseConfigured ||
        remote.peerId === selfId
      ) {
        return;
      }

      const { pairKey, offererId, answererId } = buildPairKey(
        selfId,
        remote.peerId
      );
      const isOfferer = offererId === selfId;
      const negotiationId = isOfferer
        ? `${mySessionId}__${remote.sessionId}`
        : `${remote.sessionId}__${mySessionId}`;

      // Already connected/negotiating with this exact remote session
      const existing = meshPeersRef.current.get(remote.peerId);
      if (existing) {
        if (existing.negotiationId === negotiationId && !existing.closing) {
          if (existing.name !== remote.name) {
            existing.name = remote.name;
            syncMeshRemotePeersUI();
          }
          return;
        }
        closeSingleMeshPeer(remote.peerId, false);
      }

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const rawRemoteStream = new MediaStream();

      const entry: MeshPeerEntry = {
        peerId: remote.peerId,
        name: remote.name || "لاعب",
        remoteSessionId: remote.sessionId,
        negotiationId,
        pairKey,
        isOfferer,
        pc,
        rawRemoteStream,
        publishedStream: null,
        connectionState: "connecting",
        remoteDescSet: false,
        answerSent: false,
        pendingIce: [],
        addedCandidateIds: new Set<string>(),
        pairDocUnsub: null,
        candUnsub: null,
        closing: false,
      };

      meshPeersRef.current.set(remote.peerId, entry);
      syncMeshRemotePeersUI();

      // Add local tracks to this dedicated peer connection
      localStreamNow.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamNow);
      });

      pc.ontrack = (event) => {
        if (entry.closing) return;
        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
            ? [event.track]
            : [];

        let changed = false;
        incomingTracks.forEach((track) => {
          if (!entry.rawRemoteStream.getTracks().some((t) => t.id === track.id)) {
            entry.rawRemoteStream.addTrack(track);
            changed = true;
          }
        });

        if (changed || !entry.publishedStream) {
          entry.publishedStream = new MediaStream(
            entry.rawRemoteStream.getTracks()
          );
          syncMeshRemotePeersUI();
        }
      };

      const db = getDbOrThrow();
      const localCandCollectionName = isOfferer
        ? "offererCandidates"
        : "answererCandidates";
      const remoteCandCollectionName = isOfferer
        ? "answererCandidates"
        : "offererCandidates";

      const localCandCol = collection(
        db,
        ROOMS_COLLECTION,
        roomCode,
        CALL_PEERS_COLLECTION,
        pairKey,
        localCandCollectionName
      );
      const remoteCandCol = collection(
        db,
        ROOMS_COLLECTION,
        roomCode,
        CALL_PEERS_COLLECTION,
        pairKey,
        remoteCandCollectionName
      );

      pc.onicecandidate = (event) => {
        if (entry.closing || !event.candidate) return;
        void addDoc(localCandCol, {
          negotiationId,
          candidate: event.candidate.toJSON(),
          createdAt: serverTimestamp(),
        }).catch(() => {
          // Ignore transient write error
        });
      };

      pc.onconnectionstatechange = () => {
        if (entry.closing) return;
        entry.connectionState = pc.connectionState;
        if (pc.connectionState === "failed" || pc.connectionState === "closed") {
          // Close ONLY this broken peer without dropping other connected peers
          closeSingleMeshPeer(remote.peerId, true);
          return;
        }
        syncMeshRemotePeersUI();
      };

      // Subscribe to remote ICE candidates for this pair & negotiationId
      entry.candUnsub = onSnapshot(remoteCandCol, (snapshot) => {
        if (entry.closing) return;
        snapshot.docChanges().forEach((change) => {
          if (change.type !== "added") return;
          if (entry.addedCandidateIds.has(change.doc.id)) return;
          const data = change.doc.data();
          if (data.negotiationId !== negotiationId || !data.candidate) return;

          entry.addedCandidateIds.add(change.doc.id);
          const candidateInit = data.candidate as RTCIceCandidateInit;

          if (entry.remoteDescSet) {
            void entry.pc
              .addIceCandidate(new RTCIceCandidate(candidateInit))
              .catch(() => {
                // Ignore stale ICE
              });
          } else {
            entry.pendingIce.push(candidateInit);
          }
        });
      });

      const pairDocRef = getPairDocRef(pairKey);
      const pairCallType: CallType =
        callTypeRef.current === "video" || remote.callType === "video"
          ? "video"
          : "voice";

      // Subscribe to pair signaling document (offer/answer)
      entry.pairDocUnsub = onSnapshot(pairDocRef, async (snapshot) => {
        if (entry.closing || !snapshot.exists()) return;
        const data = snapshot.data() as CallPairSignalDoc;
        if (data.negotiationId !== negotiationId) return;

        if (isOfferer) {
          // Offerer waits for Answerer's SDP Answer
          if (data.answer && !entry.remoteDescSet) {
            try {
              await entry.pc.setRemoteDescription(
                new RTCSessionDescription(data.answer)
              );
              entry.remoteDescSet = true;
              await flushMeshPendingIce(entry);
            } catch {
              // Ignore negotiation error for this single peer
            }
          }
        } else {
          // Answerer waits for Offerer's SDP Offer
          if (data.offer && !entry.answerSent) {
            entry.answerSent = true;
            try {
              await entry.pc.setRemoteDescription(
                new RTCSessionDescription(data.offer)
              );
              entry.remoteDescSet = true;
              await flushMeshPendingIce(entry);

              if (entry.closing) return;
              const answer = await entry.pc.createAnswer();
              await entry.pc.setLocalDescription(answer);

              await updateDoc(pairDocRef, {
                answer: {
                  type: answer.type,
                  sdp: answer.sdp ?? "",
                },
                updatedAt: serverTimestamp(),
              });
            } catch {
              entry.answerSent = false;
            }
          }
        }
      });

      // Deterministic Offerer initiates SDP Offer for this pair
      if (isOfferer) {
        try {
          await clearPairSignalDocs(pairKey, false);
          if (entry.closing) return;

          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: pairCallType === "video",
          });
          if (entry.closing) return;
          await pc.setLocalDescription(offer);

          await setDoc(pairDocRef, {
            pairKey,
            offererId,
            answererId,
            negotiationId,
            callType: pairCallType,
            offer: {
              type: offer.type,
              sdp: offer.sdp ?? "",
            },
            answer: null,
            updatedAt: serverTimestamp(),
          });
        } catch {
          closeSingleMeshPeer(remote.peerId, true);
        }
      }
    },
    [
      roomCode,
      closeSingleMeshPeer,
      syncMeshRemotePeersUI,
      getPairDocRef,
      flushMeshPendingIce,
      clearPairSignalDocs,
    ]
  );

  const cleanupMyMeshSignalingDocs = useCallback(
    async (peerIdsToClean: string[]) => {
      if (!roomCode || !isFirebaseConfigured) return;
      const selfId = myPeerIdRef.current;
      try {
        await deleteDoc(getParticipantDocRef(selfId));
      } catch {
        // Ignore if already deleted
      }

      await Promise.all(
        peerIdsToClean
          .filter((id) => id && id !== selfId)
          .map((otherId) => {
            const { pairKey } = buildPairKey(selfId, otherId);
            return clearPairSignalDocs(pairKey, true);
          })
      );
    },
    [roomCode, getParticipantDocRef, clearPairSignalDocs]
  );

  /* =====================================================================
     LEGACY 2-PLAYER WEBRTC (couples — preserved as direct signaling)
     ===================================================================== */
  const createCouplesPeerConnection = useCallback(
    (
      stream: MediaStream,
      candidateCollectionName: "callerCandidates" | "calleeCandidates",
      callId: string,
      partnerDisplayName: string
    ) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);
      setRemotePeers([
        {
          peerId: "partner",
          name: partnerDisplayName,
          stream: null,
          connectionState: "connecting",
        },
      ]);

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : event.track
            ? [event.track]
            : [];

        incomingTracks.forEach((track) => {
          if (!remote.getTracks().some((t) => t.id === track.id)) {
            remote.addTrack(track);
          }
        });

        const freshStream = new MediaStream(remote.getTracks());
        setRemoteStream(freshStream);
        setRemotePeers([
          {
            peerId: "partner",
            name: partnerDisplayName,
            stream: freshStream,
            connectionState: pc.connectionState,
          },
        ]);
      };

      const db = getDbOrThrow();
      const localCandCol = collection(
        db,
        ROOMS_COLLECTION,
        roomCode,
        VOICE_CALL_COLLECTION,
        VOICE_CALL_DOC_ID,
        candidateCollectionName
      );

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void addDoc(localCandCol, {
            callId,
            candidate: event.candidate.toJSON(),
            createdAt: serverTimestamp(),
          }).catch(() => {
            // Ignore transient write error
          });
        }
      };

      pc.onconnectionstatechange = () => {
        setRemotePeers((prev) =>
          prev.map((p) => ({ ...p, connectionState: pc.connectionState }))
        );
        if (pc.connectionState === "connected") {
          setCallState("connected");
        } else if (
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          if (callStateRef.current !== "idle") {
            setError("انقطع الاتصال، يمكنك إعادة المحاولة.");
            teardownLocalResources();
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [roomCode, teardownLocalResources]
  );

  const subscribeCouplesRemoteCandidates = useCallback(
    (
      candidateCollectionName: "callerCandidates" | "calleeCandidates",
      callId: string
    ) => {
      if (candidatesUnsubRef.current) {
        candidatesUnsubRef.current();
      }
      const db = getDbOrThrow();
      const remoteCandCol = collection(
        db,
        ROOMS_COLLECTION,
        roomCode,
        VOICE_CALL_COLLECTION,
        VOICE_CALL_DOC_ID,
        candidateCollectionName
      );

      candidatesUnsubRef.current = onSnapshot(remoteCandCol, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== "added") return;
          if (addedCandidateIdsRef.current.has(change.doc.id)) return;
          const data = change.doc.data();
          if (data.callId !== callId || !data.candidate) return;

          addedCandidateIdsRef.current.add(change.doc.id);
          const candidateInit = data.candidate as RTCIceCandidateInit;

          if (pcRef.current && remoteDescSetRef.current) {
            void pcRef.current
              .addIceCandidate(new RTCIceCandidate(candidateInit))
              .catch(() => {
                // Ignore stale ICE
              });
          } else {
            pendingIceRef.current.push(candidateInit);
          }
        });
      });
    },
    [roomCode]
  );

  /* =====================================================================
     JOIN / START CALL (Handles both Couples 1:1 & Group Mesh)
     ===================================================================== */
  const joinMeshCall = useCallback(
    async (requestedType: CallType) => {
      setError(null);
      setBusy(true);
      setCallType(requestedType);
      callTypeRef.current = requestedType;
      setFacingMode("user");
      dismissedMeshRosterSigRef.current = null;

      try {
        const stream = await requestMediaStream(requestedType, "user");
        localStreamRef.current = stream;
        setLocalStream(stream);

        const sessionId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        meshSessionIdRef.current = sessionId;
        meshInCallRef.current = true;

        const selfId = myPeerIdRef.current;
        await setDoc(getParticipantDocRef(selfId), {
          peerId: selfId,
          name: myNameRef.current || "لاعب",
          callType: requestedType,
          sessionId,
          joinedAt: Date.now(),
          updatedAt: serverTimestamp(),
        });

        const others = latestMeshParticipantsRef.current.filter(
          (p) => p.peerId !== selfId && isParticipantFresh(p)
        );
        setCallState(others.length > 0 ? "connecting" : "calling");

        await Promise.all(others.map((p) => connectToMeshParticipant(p)));
      } catch (err) {
        teardownLocalResources();
        setError(mapMediaErrorToArabic(err, requestedType));
      } finally {
        setBusy(false);
      }
    },
    [
      requestMediaStream,
      getParticipantDocRef,
      connectToMeshParticipant,
      teardownLocalResources,
    ]
  );

  const startCall = useCallback(
    async (requestedType: CallType) => {
      if (!roomCode || !enabled || busy) return;

      // In group Mesh mode, starting a call when idle or incoming joins the group call
      if (isMeshModeRef.current) {
        if (
          callStateRef.current !== "idle" &&
          callStateRef.current !== "incoming"
        ) {
          return;
        }
        await joinMeshCall(requestedType);
        return;
      }

      // Couples 1:1 direct signaling path
      if (callStateRef.current !== "idle") return;
      setError(null);
      setBusy(true);
      setCallType(requestedType);
      setFacingMode("user");

      try {
        const stream = await requestMediaStream(requestedType, "user");
        localStreamRef.current = stream;
        setLocalStream(stream);

        await clearCandidatesSubcollections();

        const callId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        activeCallIdRef.current = callId;
        remoteDescSetRef.current = false;
        pendingIceRef.current = [];
        addedCandidateIdsRef.current.clear();

        const pc = createCouplesPeerConnection(
          stream,
          "callerCandidates",
          callId,
          myRole === "host" ? "الضيف" : "المضيف"
        );
        subscribeCouplesRemoteCandidates("calleeCandidates", callId);

        const offer = await pc.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: requestedType === "video",
        });
        await pc.setLocalDescription(offer);

        const callDocRef = getCallDocRef();
        await setDoc(callDocRef, {
          callId,
          callType: requestedType,
          status: "ringing",
          callerRole: myRole,
          callerName: myName,
          offer: {
            type: offer.type,
            sdp: offer.sdp ?? "",
          },
          answer: null,
          updatedAt: serverTimestamp(),
        });

        setCallState("calling");
      } catch (err) {
        teardownLocalResources();
        setError(mapMediaErrorToArabic(err, requestedType));
      } finally {
        setBusy(false);
      }
    },
    [
      roomCode,
      enabled,
      busy,
      joinMeshCall,
      myRole,
      myName,
      requestMediaStream,
      clearCandidatesSubcollections,
      createCouplesPeerConnection,
      subscribeCouplesRemoteCandidates,
      getCallDocRef,
      teardownLocalResources,
    ]
  );

  /* ---------- Accept Incoming Call ---------- */
  const acceptCall = useCallback(async () => {
    if (!roomCode || !enabled || busy) return;

    if (isMeshModeRef.current) {
      const activeOthers = latestMeshParticipantsRef.current.filter(
        (p) => p.peerId !== myPeerIdRef.current && isParticipantFresh(p)
      );
      const groupCallType: CallType = activeOthers.some(
        (p) => p.callType === "video"
      )
        ? "video"
        : "voice";
      await joinMeshCall(groupCallType);
      return;
    }

    // Couples 1:1 accept
    const callDoc = latestCallDocRef.current;
    if (!callDoc || !callDoc.offer || !callDoc.callId) return;

    const incomingType: CallType =
      callDoc.callType === "video" ? "video" : "voice";

    setError(null);
    setBusy(true);
    setCallType(incomingType);
    setFacingMode("user");
    setCallState("connecting");

    try {
      const stream = await requestMediaStream(incomingType, "user");
      localStreamRef.current = stream;
      setLocalStream(stream);

      const callId = callDoc.callId;
      activeCallIdRef.current = callId;
      remoteDescSetRef.current = false;
      pendingIceRef.current = [];
      addedCandidateIdsRef.current.clear();

      const pc = createCouplesPeerConnection(
        stream,
        "calleeCandidates",
        callId,
        callDoc.callerName || (callDoc.callerRole === "host" ? "المضيف" : "الضيف")
      );
      subscribeCouplesRemoteCandidates("callerCandidates", callId);

      await pc.setRemoteDescription(new RTCSessionDescription(callDoc.offer));
      remoteDescSetRef.current = true;
      await flushPendingIceCandidates();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const callDocRef = getCallDocRef();
      await updateDoc(callDocRef, {
        status: "connected",
        answer: {
          type: answer.type,
          sdp: answer.sdp ?? "",
        },
        updatedAt: serverTimestamp(),
      });

      setCallState("connected");
    } catch (err) {
      teardownLocalResources();
      setError(mapMediaErrorToArabic(err, incomingType));
    } finally {
      setBusy(false);
    }
  }, [
    roomCode,
    enabled,
    busy,
    joinMeshCall,
    requestMediaStream,
    createCouplesPeerConnection,
    subscribeCouplesRemoteCandidates,
    flushPendingIceCandidates,
    getCallDocRef,
    teardownLocalResources,
  ]);

  /* ---------- Reject Incoming Call ---------- */
  const rejectCall = useCallback(async () => {
    if (!roomCode || !isFirebaseConfigured) return;
    setError(null);

    if (isMeshModeRef.current) {
      // Dismiss locally without ending the active group call for other participants
      const sig = latestMeshParticipantsRef.current
        .filter((p) => p.peerId !== myPeerIdRef.current && isParticipantFresh(p))
        .map((p) => p.sessionId)
        .sort()
        .join("|");
      dismissedMeshRosterSigRef.current = sig || "dismissed";
      setIncomingCallerName("");
      setCallState("idle");
      return;
    }

    // Couples 1:1 reject ends the call
    teardownLocalResources();
    try {
      const callDocRef = getCallDocRef();
      await setDoc(callDocRef, {
        callId: null,
        callType: null,
        status: "ended",
        callerRole: null,
        callerName: null,
        offer: null,
        answer: null,
        updatedAt: serverTimestamp(),
      });
      await clearCandidatesSubcollections();
    } catch {
      // Ignore
    }
  }, [
    roomCode,
    teardownLocalResources,
    getCallDocRef,
    clearCandidatesSubcollections,
  ]);

  /* ---------- Hang Up Active/Ringing Call ---------- */
  const hangUp = useCallback(async () => {
    setError(null);

    if (isMeshModeRef.current) {
      const peersToClean = Array.from(
        new Set([
          ...Array.from(meshPeersRef.current.keys()),
          ...latestMeshParticipantsRef.current.map((p) => p.peerId),
        ])
      );
      // Remember current active roster so hanging up doesn't immediately re-ring us
      const remainingSig = latestMeshParticipantsRef.current
        .filter((p) => p.peerId !== myPeerIdRef.current && isParticipantFresh(p))
        .map((p) => p.sessionId)
        .sort()
        .join("|");
      dismissedMeshRosterSigRef.current = remainingSig || null;

      teardownLocalResources();
      await cleanupMyMeshSignalingDocs(peersToClean);
      return;
    }

    // Couples 1:1 hang up
    teardownLocalResources();
    if (!roomCode || !isFirebaseConfigured) return;
    try {
      const callDocRef = getCallDocRef();
      await setDoc(callDocRef, {
        callId: null,
        callType: null,
        status: "ended",
        callerRole: null,
        callerName: null,
        offer: null,
        answer: null,
        updatedAt: serverTimestamp(),
      });
      await clearCandidatesSubcollections();
    } catch {
      // Ignore
    }
  }, [
    roomCode,
    teardownLocalResources,
    cleanupMyMeshSignalingDocs,
    getCallDocRef,
    clearCandidatesSubcollections,
  ]);

  /* ---------- Toggle Microphone Mute ---------- */
  const toggleMute = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setIsMuted((prev) => {
      const next = !prev;
      stream.getAudioTracks().forEach((track) => {
        track.enabled = !next;
      });
      return next;
    });
  }, []);

  /* ---------- Toggle Camera On / Off ---------- */
  const toggleCamera = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    setIsCameraOff((prev) => {
      const next = !prev;
      stream.getVideoTracks().forEach((track) => {
        track.enabled = !next;
      });
      return next;
    });
  }, []);

  /* ---------- Switch Camera (Front / Rear on Mobile — works across ALL Mesh peers) ---------- */
  const switchCamera = useCallback(async () => {
    if (
      callType !== "video" ||
      switchingCamera ||
      !localStreamRef.current ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }

    const nextMode: FacingMode =
      facingMode === "user" ? "environment" : "user";
    setSwitchingCamera(true);
    setError(null);

    try {
      const oldStream = localStreamRef.current;
      const oldVideoTracks = oldStream.getVideoTracks();
      oldVideoTracks.forEach((t) => t.stop());

      let newVideoStream: MediaStream;
      try {
        newVideoStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { exact: nextMode },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });
      } catch {
        newVideoStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: nextMode },
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
        });
      }

      const newVideoTrack = newVideoStream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      newVideoTrack.enabled = !isCameraOffRef.current;

      oldVideoTracks.forEach((t) => oldStream.removeTrack(t));
      oldStream.addTrack(newVideoTrack);
      setLocalStream(new MediaStream(oldStream.getTracks()));

      // Replace track on couples 1:1 PC if present
      if (pcRef.current) {
        const videoSender = pcRef.current
          .getSenders()
          .find((sender) => sender.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        }
      }

      // Replace track across ALL live Mesh WebRTC peer connections
      const replacePromises: Promise<void>[] = [];
      meshPeersRef.current.forEach((entry) => {
        if (entry.closing) return;
        const videoSender = entry.pc
          .getSenders()
          .find((sender) => sender.track?.kind === "video");
        if (videoSender) {
          replacePromises.push(videoSender.replaceTrack(newVideoTrack));
        }
      });
      if (replacePromises.length > 0) {
        await Promise.allSettled(replacePromises);
      }

      setFacingMode(nextMode);
    } catch {
      setError("تعذر تبديل الكاميرا على هذا الجهاز (قد تتوفر كاميرا واحدة فقط).");
    } finally {
      setSwitchingCamera(false);
    }
  }, [callType, facingMode, switchingCamera]);

  /* =====================================================================
     FIRESTORE SIGNALING LISTENERS (Section-aware: Couples vs Group Mesh)
     ===================================================================== */

  // 1. Group Mesh Listener (`boys`, `girls`, `kids`)
  useEffect(() => {
    if (!roomCode || !enabled || !isFirebaseConfigured || !isMeshMode) return;

    const db = getDbOrThrow();
    const participantsCol = collection(
      db,
      ROOMS_COLLECTION,
      roomCode,
      CALL_PARTICIPANTS_COLLECTION
    );

    const unsub = onSnapshot(participantsCol, (snapshot) => {
      const freshParticipants: CallParticipantDoc[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as CallParticipantDoc;
        if (isParticipantFresh(data)) {
          freshParticipants.push({
            ...data,
            peerId: data.peerId || docSnap.id,
          });
        }
      });

      latestMeshParticipantsRef.current = freshParticipants;
      const selfId = myPeerIdRef.current;
      const others = freshParticipants.filter((p) => p.peerId !== selfId);

      // If no one else is in the call, clear any dismissed-banner memory
      if (others.length === 0) {
        dismissedMeshRosterSigRef.current = null;
      }

      if (meshInCallRef.current) {
        // Close ONLY peers that left the call roster
        const otherIds = new Set(others.map((p) => p.peerId));
        Array.from(meshPeersRef.current.keys()).forEach((existingPeerId) => {
          if (!otherIds.has(existingPeerId)) {
            closeSingleMeshPeer(existingPeerId, false);
          }
        });

        // Connect to any newly joined peers (existing peers stay untouched)
        others.forEach((remote) => {
          void connectToMeshParticipant(remote);
        });

        syncMeshRemotePeersUI();
      } else {
        // Not currently in call: show incoming call banner if active group call exists
        const rosterSig = others
          .map((p) => p.sessionId)
          .sort()
          .join("|");

        if (others.length > 0) {
          if (dismissedMeshRosterSigRef.current !== rosterSig) {
            const hasVideo = others.some((p) => p.callType === "video");
            setCallType(hasVideo ? "video" : "voice");
            const firstName = others[0]?.name || "لاعب";
            const label =
              others.length === 1
                ? firstName
                : `${firstName} و ${others.length - 1} آخرين`;
            setIncomingCallerName(label);
            setCallState("incoming");
          }
        } else if (callStateRef.current === "incoming") {
          setIncomingCallerName("");
          setCallState("idle");
        }
      }
    });

    return () => unsub();
  }, [
    roomCode,
    enabled,
    isMeshMode,
    closeSingleMeshPeer,
    connectToMeshParticipant,
    syncMeshRemotePeersUI,
  ]);

  // Mesh participant heartbeat while in a group call
  useEffect(() => {
    if (!roomCode || !enabled || !isFirebaseConfigured || !isMeshMode) return;
    if (
      callState !== "calling" &&
      callState !== "connecting" &&
      callState !== "connected"
    ) {
      return;
    }

    const pulse = () => {
      if (!meshInCallRef.current || !meshSessionIdRef.current) return;
      void updateDoc(getParticipantDocRef(myPeerIdRef.current), {
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // Ignore transient failure
      });
    };

    const id = window.setInterval(pulse, PARTICIPANT_HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [roomCode, enabled, isMeshMode, callState, getParticipantDocRef]);

  // 2. Legacy 2-Player Listener (`couples` — unchanged direct signaling)
  useEffect(() => {
    if (!roomCode || !enabled || !isFirebaseConfigured || isMeshMode) return;

    const callDocRef = getCallDocRef();
    const unsub = onSnapshot(callDocRef, async (snapshot) => {
      if (!snapshot.exists()) {
        latestCallDocRef.current = null;
        if (callStateRef.current !== "idle") {
          teardownLocalResources();
        }
        return;
      }

      const data = snapshot.data() as VoiceCallDoc;
      latestCallDocRef.current = data;

      // Incoming call from partner
      if (
        data.status === "ringing" &&
        data.callerRole &&
        data.callerRole !== myRole &&
        data.offer
      ) {
        if (callStateRef.current === "idle") {
          setCallType(data.callType === "video" ? "video" : "voice");
          setIncomingCallerName(
            data.callerName || (data.callerRole === "host" ? "المضيف" : "الضيف")
          );
          setCallState("incoming");
        }
        return;
      }

      // Caller receives Callee's SDP Answer
      if (
        data.status === "connected" &&
        data.callerRole === myRole &&
        data.answer &&
        data.callId &&
        data.callId === activeCallIdRef.current &&
        pcRef.current &&
        !remoteDescSetRef.current
      ) {
        try {
          setCallState("connecting");
          await pcRef.current.setRemoteDescription(
            new RTCSessionDescription(data.answer)
          );
          remoteDescSetRef.current = true;
          await flushPendingIceCandidates();
          setCallState("connected");
        } catch {
          setError("تعذر إتمام الربط، حاول الاتصال مرة أخرى.");
          teardownLocalResources();
        }
        return;
      }

      if (data.status === "ended" || data.status === "idle") {
        if (callStateRef.current !== "idle") {
          teardownLocalResources();
        }
      }
    });

    return () => unsub();
  }, [
    roomCode,
    enabled,
    isMeshMode,
    myRole,
    getCallDocRef,
    flushPendingIceCandidates,
    teardownLocalResources,
  ]);

  /* ---------- Reset call cleanly if section switches between Couples & Group ---------- */
  const prevMeshModeRef = useRef<boolean>(isMeshMode);
  useEffect(() => {
    if (prevMeshModeRef.current !== isMeshMode) {
      const wasMesh = prevMeshModeRef.current;
      prevMeshModeRef.current = isMeshMode;
      if (callStateRef.current !== "idle") {
        if (wasMesh) {
          const peerIds = Array.from(meshPeersRef.current.keys());
          teardownLocalResources();
          void cleanupMyMeshSignalingDocs(peerIds);
        } else {
          teardownLocalResources();
        }
      }
    }
  }, [isMeshMode, teardownLocalResources, cleanupMyMeshSignalingDocs]);

  /* ---------- Call Duration Counter ---------- */
  useEffect(() => {
    if (callState !== "connected") {
      setDurationSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setDurationSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [callState]);

  /* ---------- Cleanup on Page Leave / Tab Close / Unmount ---------- */
  useEffect(() => {
    const cleanupOnLeave = () => {
      const wasActive = callStateRef.current !== "idle";
      if (isMeshModeRef.current) {
        const wasInMesh = meshInCallRef.current;
        const peerIds = Array.from(
          new Set([
            ...Array.from(meshPeersRef.current.keys()),
            ...latestMeshParticipantsRef.current.map((p) => p.peerId),
          ])
        );
        teardownLocalResources();
        if (wasInMesh && roomCode && isFirebaseConfigured) {
          void cleanupMyMeshSignalingDocs(peerIds);
        }
        return;
      }

      teardownLocalResources();
      if (wasActive && roomCode && isFirebaseConfigured) {
        void setDoc(getCallDocRef(), {
          callId: null,
          callType: null,
          status: "ended",
          callerRole: null,
          callerName: null,
          offer: null,
          answer: null,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        void clearCandidatesSubcollections();
      }
    };

    window.addEventListener("pagehide", cleanupOnLeave);
    window.addEventListener("beforeunload", cleanupOnLeave);

    return () => {
      window.removeEventListener("pagehide", cleanupOnLeave);
      window.removeEventListener("beforeunload", cleanupOnLeave);
      cleanupOnLeave();
    };
  }, [
    roomCode,
    teardownLocalResources,
    cleanupMyMeshSignalingDocs,
    getCallDocRef,
    clearCandidatesSubcollections,
  ]);

  return {
    callState,
    callType,
    isGroupCall: isMeshMode,
    incomingCallerName,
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
    startCall,
    acceptCall,
    rejectCall,
    hangUp,
    toggleMute,
    toggleCamera,
    switchCamera,
    clearError: () => setError(null),
  };
}
