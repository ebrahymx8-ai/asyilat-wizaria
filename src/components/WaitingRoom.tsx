"use client";

import React, { useState } from "react";
import { Check, Copy, Radio, Send, Share2 } from "lucide-react";

interface WaitingRoomProps {
  roomCode: string;
  hostName: string;
}

export function WaitingRoom({ roomCode, hostName }: WaitingRoomProps) {
  const [copied, setCopied] = useState<"code" | "link" | null>(null);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/${roomCode}`
      : "";

  const whatsappMessage = `أهلاً! افتح غرفة "أسئلة وزارية" معي ⚡💖\nرقم الضيف: ${roomCode}\nالرابط المباشر: ${shareUrl}`;

  async function handleCopy(value: string, type: "code" | "link") {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(type);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      // ignore
    }
  }

  function handleWhatsappShare() {
    const url = `https://wa.me/?text=${encodeURIComponent(whatsappMessage)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <section className="cyber-card-pink animate-fade-in-up rounded-3xl p-6 text-center">
      {/* Live Radar Pulse */}
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] glow-pink">
        <Radio className="h-8 w-8 animate-pulse text-[var(--th-p1)]" />
      </div>

      <h2 className="mt-4 text-xl font-black text-[var(--th-text)]">
        أهلاً {hostName} — الغرفة جاهزة!
      </h2>
      <p className="mt-1.5 text-sm text-[var(--th-text-secondary)]">
        أرسل{" "}
        <span className="font-black text-[var(--th-accent-text)]">
          رقم الضيف
        </span>{" "}
        أو الرابط لشريكك ليدخل معك فوراً
      </p>

      {/* Giant Room Code Box */}
      <div className="mt-5 rounded-2xl border-2 border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-5 glow-yellow">
        <p className="text-xs font-bold tracking-widest text-[var(--th-accent-text)] opacity-85">
          رقم الضيف (كود الغرفة)
        </p>
        <div
          dir="ltr"
          className="cyber-num mt-1 text-5xl font-black tracking-[0.28em] text-[var(--th-accent-text)] text-glow-yellow"
        >
          {roomCode}
        </div>
      </div>

      {/* Quick Share & Copy Actions */}
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => handleCopy(roomCode, "code")}
          className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--th-accent-border)] bg-[var(--th-accent-soft)] px-4 py-3 text-sm font-extrabold text-[var(--th-accent-text)] transition active:scale-95"
        >
          {copied === "code" ? (
            <Check className="h-4 w-4" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
          <span>{copied === "code" ? "تم نسخ الرقم" : "نسخ الرقم"}</span>
        </button>

        <button
          type="button"
          onClick={() => handleCopy(whatsappMessage, "link")}
          className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-4 py-3 text-sm font-extrabold text-[var(--th-p2-text)] transition active:scale-95"
        >
          {copied === "link" ? (
            <Check className="h-4 w-4" />
          ) : (
            <Share2 className="h-4 w-4" />
          )}
          <span>{copied === "link" ? "تم نسخ الرابط" : "نسخ الدعوة"}</span>
        </button>
      </div>

      <button
        type="button"
        onClick={handleWhatsappShare}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[var(--th-p2)] px-5 py-3.5 text-sm font-black text-[var(--th-p2-on)] transition active:scale-[0.98] glow-cyan"
      >
        <Send className="h-4 w-4" />
        <span>إرسال الدعوة عبر واتساب</span>
      </button>

      {/* Waiting indicator */}
      <div className="mt-6 flex items-center justify-center gap-2 text-xs font-bold text-[var(--th-text-muted)]">
        <span className="h-2 w-2 animate-ping rounded-full bg-[var(--th-p2)]" />
        <span>بانتظار دخول الضيف باستخدام الرقم {roomCode}...</span>
      </div>
    </section>
  );
}
