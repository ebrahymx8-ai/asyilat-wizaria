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
import type { CallType, PlayerRole, VoiceCallDoc } from "@/lib/types";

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

export type FacingMode = "user" | "environment";

interface UseMediaCallParams {
  roomCode: string;
  myRole: PlayerRole;
  myName: string;
  enabled: boolean;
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
  myRole,
  myName,
  enabled,
}: UseMediaCallParams) {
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

  // Stateful streams so PiP minimize/expand never loses attached media tracks
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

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
  const isCameraOffRef = useRef(false);

  useEffect(() => {
    callStateRef.current = callState;
  }, [callState]);

  useEffect(() => {
    isCameraOffRef.current = isCameraOff;
  }, [isCameraOff]);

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

    setLocalStream(null);
    setRemoteStream(null);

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

  const createPeerConnection = useCallback(
    (
      stream: MediaStream,
      candidateCollectionName: "callerCandidates" | "calleeCandidates",
      callId: string
    ) => {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);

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

        // Clone reference to notify React video/audio elements cleanly
        setRemoteStream(new MediaStream(remote.getTracks()));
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

  /* ---------- Start Call (Voice or Video) ---------- */
  const startCall = useCallback(
    async (requestedType: CallType) => {
      if (!roomCode || !enabled || busy || callStateRef.current !== "idle") {
        return;
      }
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

        const pc = createPeerConnection(stream, "callerCandidates", callId);
        subscribeRemoteCandidates("calleeCandidates", callId);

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
      myRole,
      myName,
      requestMediaStream,
      clearCandidatesSubcollections,
      createPeerConnection,
      subscribeRemoteCandidates,
      getCallDocRef,
      teardownLocalResources,
    ]
  );

  /* ---------- Accept Incoming Call (Matches Incoming CallType) ---------- */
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

      const pc = createPeerConnection(stream, "calleeCandidates", callId);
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
      setError(mapMediaErrorToArabic(err, incomingType));
    } finally {
      setBusy(false);
    }
  }, [
    roomCode,
    enabled,
    busy,
    requestMediaStream,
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

  /* ---------- Switch Camera (Front / Rear on Mobile) ---------- */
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
      // Stop existing video track first (required on mobile browsers with single camera lock)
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

      // Replace video track inside local stream
      oldVideoTracks.forEach((t) => oldStream.removeTrack(t));
      oldStream.addTrack(newVideoTrack);
      setLocalStream(new MediaStream(oldStream.getTracks()));

      // Seamlessly replace video track on live WebRTC peer connection
      const pc = pcRef.current;
      if (pc) {
        const videoSender = pc
          .getSenders()
          .find((sender) => sender.track?.kind === "video");
        if (videoSender) {
          await videoSender.replaceTrack(newVideoTrack);
        }
      }

      setFacingMode(nextMode);
    } catch {
      setError("تعذر تبديل الكاميرا على هذا الجهاز (قد تتوفر كاميرا واحدة فقط).");
    } finally {
      setSwitchingCamera(false);
    }
  }, [callType, facingMode, switchingCamera]);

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

  /* ---------- Cleanup on Page Leave / Tab Close / Unmount ---------- */
  useEffect(() => {
    const cleanupOnLeave = () => {
      const wasActive = callStateRef.current !== "idle";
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
    getCallDocRef,
    clearCandidatesSubcollections,
  ]);

  return {
    callState,
    callType,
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
