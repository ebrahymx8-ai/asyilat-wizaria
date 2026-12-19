"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Crown,
  KeyRound,
  Loader2,
  Sparkles,
  UserPlus,
  UserX,
  X,
  Zap,
} from "lucide-react";
import { CyberLogo } from "@/components/CyberLogo";
import { SectionSwitcher } from "@/components/SectionSwitcher";
import { useSection } from "@/components/SectionProvider";
import { isFirebaseConfigured } from "@/lib/firebase";
import { createRoom, joinRoom } from "@/lib/gameService";
import { getAvailableGames } from "@/lib/couplesData";
import { getSectionMeta } from "@/lib/sections";

type EntryTab = "host" | "guest";

export default function HomePage() {
  const router = useRouter();
  const { section, setSection } = useSection();
  const sectionMeta = getSectionMeta(section);
  const previewGames = getAvailableGames(section, 2);

  const [activeTab, setActiveTab] = useState<EntryTab>("host");
  const [hostName, setHostName] = useState("");
  const [guestName, setGuestName] = useState("");
  const [roomCode, setRoomCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kickedNotice, setKickedNotice] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("kicked") === "1") {
      setKickedNotice(true);
      try {
        window.history.replaceState({}, "", "/");
      } catch {
        // Ignore history errors
      }
    }
  }, []);

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!hostName.trim()) {
      setError("اكتب اسمك أولاً لإنشاء الغرفة.");
      return;
    }

    setLoading(true);
    try {
      const session = await createRoom(hostName, section);
      router.push(`/room/${session.roomCode}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ غير متوقع أثناء إنشاء الغرفة."
      );
      setLoading(false);
    }
  }

  async function handleJoinRoom(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanedCode = roomCode.replace(/\D/g, "").slice(0, 4);
    if (cleanedCode.length !== 4) {
      setError("أدخل رقم الضيف المكوّن من 4 أرقام.");
      return;
    }
    if (!guestName.trim()) {
      setError("اكتب اسمك قبل دخول الغرفة.");
      return;
    }

    setLoading(true);
    try {
      const session = await joinRoom(cleanedCode, guestName);
      router.push(`/room/${session.roomCode}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر الدخول للغرفة، تحقق من الرقم."
      );
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-between px-4 py-5 sm:py-8">
      <div className="space-y-5">
        {/* Kicked Player Redirect Banner */}
        {kickedNotice && (
          <div
            role="alert"
            className="cyber-card-pink animate-fade-in-up flex items-center justify-between gap-2.5 rounded-2xl border-2 border-rose-500 px-4 py-3 text-xs font-black text-[var(--th-p1-banner-text)]"
          >
            <div className="flex items-center gap-2">
              <UserX className="h-4 w-4 shrink-0 text-rose-500" />
              <span>تم طردك من الغرفة بواسطة المضيف</span>
            </div>
            <button
              type="button"
              onClick={() => setKickedNotice(false)}
              aria-label="إغلاق التنبيه"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--th-surface-alt)] text-[var(--th-text-muted)] hover:text-[var(--th-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Prominent Adaptive Hero Logo */}
        <header className="flex flex-col items-center pt-1 text-center animate-fade-in-up">
          <CyberLogo variant="hero" />
          <p className="mt-3 max-w-xs text-xs sm:text-sm leading-relaxed text-[var(--th-text-secondary)]">
            {sectionMeta.description} —{" "}
            <span className="font-extrabold text-[var(--th-p2-text)]">
              {previewGames.length} ألعاب تفاعلية
            </span>{" "}
            {section === "couples"
              ? "ثنائية مباشرة من الجوال."
              : "تدعم اللعب الجماعي لأكثر من لاعبين!"}
          </p>
        </header>

        {/* Section Picker (Couples / Boys / Girls) */}
        <div className="animate-fade-in-up">
          <SectionSwitcher
            value={section}
            onChange={(nextSection) => setSection(nextSection, true)}
          />
        </div>

        {/* Firebase Env Notice (only if not configured) */}
        {!isFirebaseConfigured && (
          <div className="cyber-card-yellow rounded-2xl p-3.5 text-xs text-[var(--th-accent-text)]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--th-accent)]" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-bold">تنبيه إعداد Firebase:</p>
                <p className="text-[var(--th-text-secondary)]">
                  ملف <code className="text-[var(--th-p2-text)]">.env.local</code>{" "}
                  غير مُعد بعد. انسخ{" "}
                  <code className="text-[var(--th-p2-text)]">.env.example</code>{" "}
                  إلى <code className="text-[var(--th-p2-text)]">.env.local</code>{" "}
                  وأضف مفاتيح مشروع Firebase لتفعيل اللعب اللحظي.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Main Entry Card */}
        <section className="cyber-card rounded-3xl p-5 sm:p-6 animate-fade-in-up">
          {/* Role Mode Switcher */}
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-[var(--th-border-subtle)] bg-[var(--th-surface-alt)] p-1.5">
            <button
              type="button"
              onClick={() => {
                setActiveTab("host");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold transition-all ${
                activeTab === "host"
                  ? "bg-[var(--th-p1)] text-[var(--th-p1-on)] glow-pink"
                  : "text-[var(--th-text-muted)] hover:text-[var(--th-text)]"
              }`}
            >
              <Crown className="h-4 w-4" />
              <span>دخول كمضيف</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("guest");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-extrabold transition-all ${
                activeTab === "guest"
                  ? "bg-[var(--th-p2)] text-[var(--th-p2-on)] glow-cyan"
                  : "text-[var(--th-text-muted)] hover:text-[var(--th-text)]"
              }`}
            >
              <UserPlus className="h-4 w-4" />
              <span>دخول كضيف</span>
            </button>
          </div>

          {/* Host Form */}
          {activeTab === "host" ? (
            <form onSubmit={handleCreateRoom} className="mt-5 space-y-4">
              <div className="rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--th-p1-banner-text)]">
                بصفتك <strong className="font-black text-[var(--th-p1-text)]">المضيف (P1)</strong>،
                ستُفتح الغرفة على{" "}
                <strong className="font-black">{sectionMeta.label} {sectionMeta.emoji}</strong>{" "}
                {section === "kids"
                  ? "بأسئلة آمنة وممتعة، وتقدر تبدّل الألعاب وتدير الجولات لحظياً."
                  : "وتقدر تبدّل القسم وتدير الألعاب والجولات لحظياً."}
              </div>

              <div>
                <label
                  htmlFor="host-name"
                  className="mb-1.5 block text-xs font-bold text-[var(--th-text-secondary)]"
                >
                  اسمك (المضيف)
                </label>
                <input
                  id="host-name"
                  type="text"
                  maxLength={22}
                  value={hostName}
                  onChange={(e) => setHostName(e.target.value)}
                  placeholder={
                    section === "boys"
                      ? "مثال: خالد أو فيصل"
                      : section === "girls"
                      ? "مثال: ريم أو سارة"
                      : section === "kids"
                      ? "مثال: عمر أو ليان"
                      : "مثال: سارة أو أحمد"
                  }
                  autoComplete="name"
                  className="w-full rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-surface-alt)] px-4 py-3.5 text-base font-bold text-[var(--th-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-p1)] focus:outline-none focus:ring-2 focus:ring-[var(--th-p1)]/25"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-3.5 py-2.5 text-xs font-bold text-[var(--th-p1-banner-text)]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-base font-black text-[var(--th-p1-on)] transition active:scale-[0.98] disabled:opacity-60 glow-pink"
                style={{
                  background:
                    "linear-gradient(to left, var(--th-p1), var(--th-p1-strong))",
                }}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>جاري فتح الغرفة...</span>
                  </>
                ) : (
                  <>
                    <Zap className="h-5 w-5" />
                    <span>إنشاء غرفة ({sectionMeta.shortLabel})</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            /* Guest Form */
            <form onSubmit={handleJoinRoom} className="mt-5 space-y-4">
              <div className="rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--th-p2-banner-text)]">
                أدخل <strong className="font-black text-[var(--th-accent-text)]">رقم الغرفة</strong>{" "}
                المكوّن من 4 أرقام للدخول الفوري كـ{" "}
                <strong className="font-black text-[var(--th-p2-text)]">لاعب منضم</strong>{" "}
                وسيتطابق لون وقسم الغرفة تلقائياً (أقسام الأولاد والبنات والأطفال تدعم أكثر من لاعبين)!
              </div>

              <div>
                <label
                  htmlFor="room-code"
                  className="mb-1.5 block text-xs font-bold text-[var(--th-text-secondary)]"
                >
                  رقم الغرفة (4 أرقام)
                </label>
                <div className="relative">
                  <input
                    id="room-code"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={4}
                    dir="ltr"
                    value={roomCode}
                    onChange={(e) =>
                      setRoomCode(e.target.value.replace(/\D/g, "").slice(0, 4))
                    }
                    placeholder="0000"
                    className="cyber-num w-full rounded-xl border border-[var(--th-accent-border)] bg-[var(--th-surface-alt)] px-4 py-3.5 text-center text-2xl font-black tracking-[0.4em] text-[var(--th-accent-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-accent)] focus:outline-none focus:ring-2 focus:ring-[var(--th-accent)]/25"
                  />
                  <KeyRound className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[var(--th-accent-text)] opacity-60" />
                </div>
              </div>

              <div>
                <label
                  htmlFor="guest-name"
                  className="mb-1.5 block text-xs font-bold text-[var(--th-text-secondary)]"
                >
                  اسمك (الضيف)
                </label>
                <input
                  id="guest-name"
                  type="text"
                  maxLength={22}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="اكتب اسمك هنا"
                  autoComplete="name"
                  className="w-full rounded-xl border border-[var(--th-p2-border)] bg-[var(--th-surface-alt)] px-4 py-3.5 text-base font-bold text-[var(--th-text)] placeholder:text-[var(--th-placeholder)] focus:border-[var(--th-p2)] focus:outline-none focus:ring-2 focus:ring-[var(--th-p2)]/25"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-[var(--th-p1-border)] bg-[var(--th-p1-soft)] px-3.5 py-2.5 text-xs font-bold text-[var(--th-p1-banner-text)]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-4 text-base font-black text-[var(--th-p2-on)] transition active:scale-[0.98] disabled:opacity-60 glow-cyan"
                style={{
                  background:
                    "linear-gradient(to left, var(--th-p2), var(--th-p2-strong))",
                }}
              >
                {loading ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span>جاري الاتصال بالغرفة...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-5 w-5" />
                    <span>دخول الغرفة الآن</span>
                  </>
                )}
              </button>
            </form>
          )}
        </section>

        {/* Mini Preview of the 6 Games */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-extrabold tracking-wide text-[var(--th-text-muted)]">
              الألعاب المتوفرة داخل الغرفة
            </h2>
            <span className="rounded-full border border-[var(--th-p2-border)] bg-[var(--th-p2-soft)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--th-p2-text)]">
              تحديث لحظي
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {previewGames.map((game) => (
              <div
                key={game.id}
                className="cyber-card flex flex-col items-center rounded-2xl px-2 py-3 text-center"
              >
                <span className="text-xl" aria-hidden="true">
                  {game.emoji}
                </span>
                <span className="mt-1.5 text-[11px] font-bold leading-tight text-[var(--th-text)]">
                  {game.title}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <footer className="mt-8 pb-2 text-center text-[11px] text-[var(--th-text-muted)]">
        أسئلة وزارية • كبلز • أولاد • بنات • أطفال • اتصال لحظي عبر Firestore
      </footer>
    </main>
  );
}
