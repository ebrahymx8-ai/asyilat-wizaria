"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  addDoc,
  collection,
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
import type { PlayerRole, VoiceCallDoc } from "@/lib/types";

const ROOMS_COLLECTION = "couples_rooms";
const VOICE_CALL_COLLECTION = "voiceCall";
const VOICE_CALL_DOC_ID = "current";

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

interface UseVoiceCallParams {
  roomCode: string;
  myRole: PlayerRole;
  myName: string;
  enabled: boolean;
}

function mapMediaErrorToArabic(err: unknown): string {
  if (typeof window !== "undefined" && !window.isSecureContext) {
    return "المكالمات الصوتية تتطلب فتح التطبيق عبر اتصال آمن (HTTPS) أو localhost.";
  }

  if (err && typeof err === "object" && "name" in err) {
    const name = String((err as { name: string }).name);
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      return "تم رفض إذن الميكروفون. اسمح للمتصفح بالوصول إلى الميكروفون من إعدادات الموقع ثم حاول مجدداً.";
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      return "لم يتم العثور على ميكروفون متصل بهذا الجهاز.";
    }
    if (name === "NotReadableError" || name === "TrackStartError") {
      return "الميكروفون مستخدم حالياً من تطبيق آخر، أغلقه وحاول مجدداً.";
    }
  }

  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "تعذر بدء المكالمة الصوتية. تأكد من اتصال الإنترنت وإذن الميكروفون.";
}

export function useVoiceCall({
  roomCode,
  myRole,
  myName,
  enabled,
}: UseVoiceCallParams) {
  const [callState, setCallState] = useState<UiCallState>("idle");
  const [incomingCallerName, setIncomingCallerName] = useState<string>("");
  const [isMuted, setIsMuted] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const candidatesUnsubRef = useRef<Unsubscribe | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const addedCandidateIdsRef = useRef<Set<string>>(new Set());
  const activeCallIdRef = useRef<string | null>(null);
  const remoteDescSetRef = useRef(false);
  const callStateRef = useRef<UiCallState>("idle");
  const latestCallDocRef = useRef<VoiceCallDoc | null>(null);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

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

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }

    pendingIceRef.current = [];
    addedCandidateIdsRef.current.clear();
    remoteDescSetRef.current = false;
    activeCallIdRef.current = null;
    setIsMuted(false);
    setDurationSec(0);
    setIncomingCallerName("");
    setCallState("idle");
  }, []);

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

  const requestMicrophoneStream = useCallback(async (): Promise<MediaStream> => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      throw new Error(
        "المتصفح لا يدعم المكالمات الصوتية أو أن الرابط غير آمن (HTTPS)."
      );
    }

    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
  }, []);

  const createPeerConnection = useCallback(
    (localStream: MediaStream, candidateCollectionName: "callerCandidates" | "calleeCandidates", callId: string) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remoteStream = new MediaStream();
      remoteStreamRef.current = remoteStream;

      localStream.getTracks().forEach((track) => {
        pc.addTrack(track, localStream);
      });

      pc.ontrack = (event) => {
        const streams = event.streams;
        if (streams && streams[0]) {
          streams[0].getTracks().forEach((track) => {
            remoteStream.addTrack(track);
          });
        } else if (event.track) {
          remoteStream.addTrack(event.track);
        }

        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play().catch(() => {
            // Autoplay fallback handled by user interaction
          });
        }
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
            // Ignore transient candidate write failure
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") {
          setCallState("connected");
        } else if (
          pc.connectionState === "failed" ||
          pc.connectionState === "closed"
        ) {
          if (callStateRef.current !== "idle") {
            setError("انقطع الاتصال الصوتي، يمكنك إعادة المحاولة.");
            teardownLocalResources();
          }
        }
      };

      pcRef.current = pc;
      return pc;
    },
    [roomCode, teardownLocalResources]
  );

  const subscribeRemoteCandidates = useCallback(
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

  /* ---------- Start Call (Caller) ---------- */
  const startCall = useCallback(async () => {
    if (!roomCode || !enabled || busy || callStateRef.current !== "idle") {
      return;
    }
    setError(null);
    setBusy(true);

    try {
      const localStream = await requestMicrophoneStream();
      localStreamRef.current = localStream;

      // Clear old signaling data so previous calls never interfere
      await clearCandidatesSubcollections();

      const callId = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      activeCallIdRef.current = callId;
      remoteDescSetRef.current = false;
      pendingIceRef.current = [];
      addedCandidateIdsRef.current.clear();

      const pc = createPeerConnection(localStream, "callerCandidates", callId);
      subscribeRemoteCandidates("calleeCandidates", callId);

      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);

      const callDocRef = getCallDocRef();
      await setDoc(callDocRef, {
        callId,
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
      setError(mapMediaErrorToArabic(err));
    } finally {
      setBusy(false);
    }
  }, [
    roomCode,
    enabled,
    busy,
    myRole,
    myName,
    requestMicrophoneStream,
    clearCandidatesSubcollections,
    createPeerConnection,
    subscribeRemoteCandidates,
    getCallDocRef,
    teardownLocalResources,
  ]);

  /* ---------- Accept Incoming Call (Callee) ---------- */
  const acceptCall = useCallback(async () => {
    const callDoc = latestCallDocRef.current;
    if (
      !roomCode ||
      !enabled ||
      busy ||
      !callDoc ||
      !callDoc.offer ||
      !callDoc.callId
    ) {
      return;
    }

    setError(null);
    setBusy(true);
    setCallState("connecting");

    try {
      const localStream = await requestMicrophoneStream();
      localStreamRef.current = localStream;

      const callId = callDoc.callId;
      activeCallIdRef.current = callId;
      remoteDescSetRef.current = false;
      pendingIceRef.current = [];
      addedCandidateIdsRef.current.clear();

      const pc = createPeerConnection(localStream, "calleeCandidates", callId);
      subscribeRemoteCandidates("callerCandidates", callId);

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
      setError(mapMediaErrorToArabic(err));
    } finally {
      setBusy(false);
    }
  }, [
    roomCode,
    enabled,
    busy,
    requestMicrophoneStream,
    createPeerConnection,
    subscribeRemoteCandidates,
    flushPendingIceCandidates,
    getCallDocRef,
    teardownLocalResources,
  ]);

  /* ---------- Reject Incoming Call ---------- */
  const rejectCall = useCallback(async () => {
    if (!roomCode || !isFirebaseConfigured) return;
    setError(null);
    teardownLocalResources();
    try {
      const callDocRef = getCallDocRef();
      await setDoc(callDocRef, {
        callId: null,
        status: "ended",
        callerRole: null,
        callerName: null,
        offer: null,
        answer: null,
        updatedAt: serverTimestamp(),
      });
      await clearCandidatesSubcollections();
    } catch {
      // Ignore network errors on reject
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
    teardownLocalResources();
    if (!roomCode || !isFirebaseConfigured) return;
    try {
      const callDocRef = getCallDocRef();
      await setDoc(callDocRef, {
        callId: null,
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

  /* ---------- Listen to Firestore Signaling Document ---------- */
  useEffect(() => {
    if (!roomCode || !enabled || !isFirebaseConfigured) return;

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

      // Incoming call from the other player
      if (
        data.status === "ringing" &&
        data.callerRole &&
        data.callerRole !== myRole &&
        data.offer
      ) {
        if (callStateRef.current === "idle") {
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
          setError("تعذر إتمام الربط الصوتي، حاول الاتصال مرة أخرى.");
          teardownLocalResources();
        }
        return;
      }

      // Call ended or idle -> clean up local streams & peer connection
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
    myRole,
    getCallDocRef,
    flushPendingIceCandidates,
    teardownLocalResources,
  ]);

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

  /* ---------- Cleanup on Page Unload / Tab Close / Unmount ---------- */
  useEffect(() => {
    const cleanupOnLeave = () => {
      const wasActive = callStateRef.current !== "idle";
      teardownLocalResources();
      if (wasActive && roomCode && isFirebaseConfigured) {
        void setDoc(getCallDocRef(), {
          callId: null,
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
  }, [roomCode, teardownLocalResources, getCallDocRef, clearCandidatesSubcollections]);

  return {
    callState,
    incomingCallerName,
    isMuted,
    durationSec,
    error,
    busy,
    remoteAudioRef,
    startCall,
    acceptCall,
    rejectCall,
    hangUp,
    toggleMute,
    clearError: () => setError(null),
  };
}
