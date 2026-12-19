import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import { SectionProvider } from "@/components/SectionProvider";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-cairo",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#18070C",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  title: "أسئلة وزارية | لعبة أسئلة وتحديات ثنائية أونلاين",
  description:
    "تطبيق ويب تفاعلي لحظي بأقسام الكبلز والأولاد والبنات — 6 ألعاب وتحديات أونلاين من الجوال بدون تحميل.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "أسئلة وزارية",
  },
};

const sectionInitScript = `
(function() {
  try {
    var s = localStorage.getItem('asyilat_wizaria_section');
    if (s === 'couples' || s === 'boys' || s === 'girls' || s === 'kids') {
      document.documentElement.setAttribute('data-section', s);
      document.documentElement.classList.toggle('dark', s === 'couples');
    } else {
      document.documentElement.setAttribute('data-section', 'couples');
      document.documentElement.classList.add('dark');
    }
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-section="couples"
      suppressHydrationWarning
      className={`${cairo.variable} dark`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: sectionInitScript }} />
      </head>
      <body className="cyber-bg-grid min-h-dvh antialiased selection:bg-[var(--th-p1)]/30 selection:text-[var(--th-text)]">
        <SectionProvider>
          <div className="relative z-10 flex min-h-dvh flex-col">
            {children}
          </div>
        </SectionProvider>
      </body>
    </html>
  );
}
