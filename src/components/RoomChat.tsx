"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Crown,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  User,
  X,
} from "lucide-react";
import {
  MAX_CHAT_MESSAGE_LENGTH,
  sendRoomMessage,
  subscribeToRoomMessages,
} from "@/lib/gameService";
import { getSectionMeta, type SectionId } from "@/lib/sections";
import type { ChatMessage, PlayerRole } from "@/lib/types";

interface RoomChatProps {
  roomCode: string;
  myRole: PlayerRole;
  myName: string;
  section: SectionId;
  listenerVersion?: number;
}

const QUICK_REACTIONS: string[] = [
  "😂",
  "🔥",
  "😳",
  "❤️",
  "🤝",
  "كفو",
  "كذاب!",
];

const BUBBLE_AUTO_HIDE_MS = 4500;
const BUBBLE_EXIT_ANIM_MS = 220;

function formatTime(msg: ChatMessage): string {
  try {
    if (!msg.createdAt || typeof msg.createdAt.toDate !== "function") {
      return "الآن";
    }
    const date = msg.createdAt.toDate();
    return date.toLocaleTimeString("ar-SA", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function RoomChat({
  roomCode,
  myRole,
  myName,
  section,
  listenerVersion = 0,
}: RoomChatProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Floating Bubble Toast state (with smooth enter/exit transition)
  const [bubbleMessage, setBubbleMessage] = useState<ChatMessage | null>(null);
  const [bubbleVisible, setBubbleVisible] = useState(false);

  const openRef = useRef(open);
  const initializedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const unmountTimerRef = useRef<number | null>(null);

  const sectionMeta = getSectionMeta(section);

  const clearBubbleTimers = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    if (unmountTimerRef.current !== null) {
      window.clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }
  }, []);

  const dismissBubble = useCallback(() => {
    clearBubbleTimers();
    setBubbleVisible(false);
    unmountTimerRef.current = window.setTimeout(() => {
      setBubbleMessage(null);
      unmountTimerRef.current = null;
    }, BUBBLE_EXIT_ANIM_MS);
  }, [clearBubbleTimers]);

  const showFloatingBubble = useCallback(
    (msg: ChatMessage) => {
      clearBubbleTimers();
      setBubbleMessage(msg);
      // Trigger smooth enter transition on next frame
      window.requestAnimationFrame(() => {
        setBubbleVisible(true);
      });
      hideTimerRef.current = window.setTimeout(() => {
        dismissBubble();
      }, BUBBLE_AUTO_HIDE_MS);
    },
    [clearBubbleTimers, dismissBubble]
  );

  // Clean up timers on unmount
  useEffect(() => {
    return () => clearBubbleTimers();
  }, [clearBubbleTimers]);

  useEffect(() => {
    openRef.current = open;
    if (open) {
      setUnreadCount(0);
      clearBubbleTimers();
      setBubbleVisible(false);
      setBubbleMessage(null);
    }
  }, [open, clearBubbleTimers]);

  // Realtime Firestore messages listener
  useEffect(() => {
    if (!roomCode) return;

    const unsub = subscribeToRoomMessages(
      roomCode,
      (nextMessages) => {
        setMessages(nextMessages);
        setChatError(null);

        // Initial load: seed seen IDs so existing old messages NEVER trigger unread/bubble
        if (!initializedRef.current) {
          nextMessages.forEach((m) => seenIdsRef.current.add(m.id));
          initializedRef.current = true;
          return;
        }

        let newlyUnread = 0;
        let latestPartnerMsg: ChatMessage | null = null;

        for (const m of nextMessages) {
          if (!seenIdsRef.current.has(m.id)) {
            seenIdsRef.current.add(m.id);
            if (!openRef.current && m.senderRole !== myRole) {
              newlyUnread += 1;
              latestPartnerMsg = m;
            }
          }
        }

        if (newlyUnread > 0) {
          setUnreadCount((prev) => prev + newlyUnread);
        }

        if (latestPartnerMsg && !openRef.current) {
          showFloatingBubble(latestPartnerMsg);
        }
      },
      () => {
        setChatError("تعذر تحميل رسائل الشات حالياً.");
      }
    );

    return () => unsub();
  }, [roomCode, myRole, listenerVersion, showFloatingBubble]);

  // Auto-scroll to latest message when opened or when new messages arrive
  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, messages.length]);

  function handleOpenFromBubble() {
    clearBubbleTimers();
    setBubbleVisible(false);
    setBubbleMessage(null);
    setUnreadCount(0);
    setOpen(true);
  }

  async function handleSendText(rawText: string) {
    const clean = rawText.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
    if (!clean || sending) return;
    setSending(true);
    setChatError(null);
    try {
      await sendRoomMessage(roomCode, myRole, myName, clean);
      if (rawText === draft) {
        setDraft("");
      }
    } catch {
      setChatError("تعذر إرسال الرسالة، حاول مجدداً.");
    } finally {
      setSending(false);
    }
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    void handleSendText(draft);
  }

  const bubbleIsHost = bubbleMessage?.senderRole === "host";

  return (
    <>
      {/* Floating Chat Bubble / Toast above the FAB when chat is closed */}
      {!open && bubbleMessage && (
        <div
          role="status"
          aria-live="polite"
          onClick={handleOpenFromBubble}
          className={`fixed bottom-20 left-4 z-40 w-[min(285px,calc(100vw-2rem))] cursor-pointer rounded-2xl border-2 p-3 text-right transition-all duration-200 ease-out ${
            bubbleVisible
              ? "translate-y-0 scale-100 opacity-100"
              : "pointer-events-none translate-y-2 scale-95 opacity-0"
          } ${
            bubbleIsHost
              ? "border-[var(--th-p1)] bg-[var(--th-surface)] glow-pink"
              : "border-[var(--th-p2)] bg-[var(--th-surface)] glow-cyan"
          }`}
          style={{
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
          }}
        >
          {/* Header Row: Sender Name + Dismiss (×) Button */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                  bubbleIsHost
                    ? "bg-[var(--th-p1-soft)] text-[var(--th-p1-text)]"
                    : "bg-[var(--th-p2-soft)] text-[var(--th-p2-text)]"
                }`}
              >
                {bubbleIsHost ? (
                  <Crown className="h-3 w-3" />
                ) : (
                  <User className="h-3 w-3" />
                )}
              </span>
              <span
                className={`truncate text-xs font-black ${
                  bubbleIsHost
                    ? "text-[var(--th-p1-text)]"
                    : "text-[var(--th-p2-text)]"
                }`}
              >
                {bubbleMessage.senderName}
              </span>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dismissBubble();
              }}
              aria-label="إخفاء الإشعار"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-muted)] transition hover:text-[var(--th-text)] active:scale-90"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Clamped Message Preview (Max 2 lines) */}
          <p className="mt-1.5 line-clamp-2 break-words text-xs font-bold leading-relaxed text-[var(--th-text)]">
            {bubbleMessage.text}
          </p>

          {/* Subtle Bubble Pointer Tail pointing toward FAB */}
          <span
            aria-hidden="true"
            className={`absolute -bottom-2 left-6 h-3.5 w-3.5 rotate-45 border-r-2 border-b-2 bg-[var(--th-surface-solid)] ${
              bubbleIsHost
                ? "border-[var(--th-p1)]"
                : "border-[var(--th-p2)]"
            }`}
          />
        </div>
      )}

      {/* Floating Chat Button (FAB) with Unread Counter Badge */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={
          unreadCount > 0
            ? `فتح الشات — ${unreadCount} رسائل غير مقروءة`
            : "فتح الشات اللحظي"
        }
        className="fixed bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-full border-2 border-[var(--th-p1-border)] bg-[var(--th-p1)] px-4 py-3 text-sm font-black text-[var(--th-p1-on)] shadow-lg transition-transform hover:scale-105 active:scale-95 glow-pink"
      >
        <MessageCircle className="h-5 w-5" />
        <span>شات</span>

        {unreadCount > 0 && (
          <span
            dir="ltr"
            className="cyber-num absolute -top-2 -right-2 inline-flex min-h-6 min-w-6 items-center justify-center rounded-full border-2 border-[var(--th-bg)] bg-[var(--th-accent)] px-1.5 text-[11px] font-black text-[var(--th-accent-on)] animate-bounce"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {/* Mobile-First Bottom Sheet / Drawer */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="شات الغرفة اللحظي"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="cyber-card animate-fade-in-up flex h-[78dvh] max-h-[620px] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border-b-0 sm:rounded-3xl sm:border-b"
          >
            {/* Drawer Handle */}
            <div className="flex justify-center pt-2.5 sm:hidden">
              <span className="h-1 w-10 rounded-full bg-[var(--th-border)]" />
            </div>

            {/* Chat Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[var(--th-border-subtle)] px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-p1)]">
                  <MessageCircle className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-[var(--th-text)]">
                    شات الغرفة اللحظي
                  </h2>
                  <p className="text-[11px] font-bold text-[var(--th-text-muted)]">
                    {sectionMeta.label} {sectionMeta.emoji} • غرفة {roomCode}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق الشات"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] text-[var(--th-text-secondary)] transition hover:text-[var(--th-text)] active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 py-8 text-center">
                  <Sparkles className="h-8 w-8 text-[var(--th-p2-text)] opacity-75" />
                  <p className="text-sm font-extrabold text-[var(--th-text)]">
                    الشات جاهز بينكم!
                  </p>
                  <p className="max-w-[230px] text-xs leading-relaxed text-[var(--th-text-muted)]">
                    أرسل رد سريع أو تعليق لحظي على الأسئلة بدون ما تطلع من
                    اللعبة.
                  </p>
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.senderRole === myRole;
                  const isHostMsg = msg.senderRole === "host";
                  const isShortEmoji =
                    msg.text.length <= 4 &&
                    !/[A-Za-z0-9\u0600-\u06FF]/.test(msg.text);

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        isMine ? "items-start" : "items-end"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-1 px-1 text-[10px] font-bold text-[var(--th-text-muted)]">
                        {isHostMsg ? (
                          <Crown className="h-3 w-3 text-[var(--th-p1-text)]" />
                        ) : (
                          <User className="h-3 w-3 text-[var(--th-p2-text)]" />
                        )}
                        <span
                          className={
                            isHostMsg
                              ? "text-[var(--th-p1-text)]"
                              : "text-[var(--th-p2-text)]"
                          }
                        >
                          {msg.senderName}
                        </span>
                        <span>•</span>
                        <span>{formatTime(msg)}</span>
                      </div>

                      <div
                        className={`max-w-[82%] break-words rounded-2xl border px-3.5 py-2.5 leading-relaxed ${
                          isShortEmoji
                            ? "px-4 py-1.5 text-2xl"
                            : "text-sm font-bold"
                        } ${
                          isMine
                            ? isHostMsg
                              ? "rounded-tr-md border-[var(--th-p1)] bg-[var(--th-p1)] text-[var(--th-p1-on)]"
                              : "rounded-tr-md border-[var(--th-p2)] bg-[var(--th-p2)] text-[var(--th-p2-on)]"
                            : isHostMsg
                            ? "rounded-tl-md border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] text-[var(--th-text)]"
                            : "rounded-tl-md border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] text-[var(--th-text)]"
                        }`}
                      >
                        {msg.text}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {chatError && (
              <p className="mx-4 mb-1 rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-3 py-1.5 text-center text-[11px] font-bold text-[var(--th-p1-banner-text)]">
                {chatError}
              </p>
            )}

            {/* Quick Emojis & Replies Bar */}
            <div className="border-t border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] px-3 pt-2.5 pb-1.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {QUICK_REACTIONS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleSendText(item)}
                    className="shrink-0 rounded-full border border-[var(--th-border)] bg-[var(--th-surface)] px-3 py-1 text-xs font-black text-[var(--th-text)] transition hover:border-[var(--th-p1)] hover:bg-[var(--th-p1-soft)] active:scale-90 disabled:opacity-50"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            {/* Message Input Form */}
            <form
              onSubmit={handleFormSubmit}
              className="flex items-center gap-2 bg-[var(--th-surface-alt)] px-3 pt-1.5 pb-3.5"
            >
              <div className="relative flex-1">
                <input
                  type="text"
                  maxLength={MAX_CHAT_MESSAGE_LENGTH}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="اكتب رسالتك هنا..."
                  className="w-full rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] py-3 pr-3.5 pl-14 text-sm font-bold text-[var(--th-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-p1)] focus:outline-none focus:ring-2 focus:ring-[var(--th-p1)]/25"
                />
                {draft.length >= 150 && (
                  <span
                    dir="ltr"
                    className={`cyber-num pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[10px] font-black ${
                      draft.length >= MAX_CHAT_MESSAGE_LENGTH
                        ? "text-[var(--th-p1)]"
                        : "text-[var(--th-text-muted)]"
                    }`}
                  >
                    {draft.length}/{MAX_CHAT_MESSAGE_LENGTH}
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={!draft.trim() || sending}
                aria-label="إرسال الرسالة"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--th-p1)] text-[var(--th-p1-on)] transition active:scale-95 disabled:opacity-45 glow-pink"
              >
                {sending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
