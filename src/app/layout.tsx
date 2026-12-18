import type { Metadata, Viewport } from "next";
import { Cairo } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const cairo = Cairo({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-cairo",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#06060E",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export const metadata: Metadata = {
  title: "أسئلة وزارية | لعبة أسئلة وتحديات ثنائية للمرتبطين",
  description:
    "تطبيق ويب تفاعلي لحظي للمرتبطين — 6 ألعاب ثنائية أونلاين مع ثيمات متعددة بدون تحميل.",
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

const themeInitScript = `
(function() {
  try {
    var t = localStorage.getItem('asyilat_wizaria_theme');
    if (t === 'cyberpunk' || t === 'pink_white' || t === 'royal_blue_white') {
      document.documentElement.setAttribute('data-theme', t);
      document.documentElement.classList.toggle('dark', t === 'cyberpunk');
    } else {
      document.documentElement.setAttribute('data-theme', 'cyberpunk');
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
      data-theme="cyberpunk"
      suppressHydrationWarning
      className={`${cairo.variable} dark`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="cyber-bg-grid min-h-dvh antialiased selection:bg-[var(--th-p1)]/30 selection:text-[var(--th-text)]">
        <div className="cyber-scanlines fixed inset-0 z-0" aria-hidden="true" />
        <ThemeProvider>
          <div className="relative z-10 flex min-h-dvh flex-col">
            {children}
          </div>
        </ThemeProvider>
      </body>
    </html>
  );
}
