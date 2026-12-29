import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoadAlert — Live Two-Wheeler Hazard Stream",
  description:
    "Real-time crowd-verified hazard alerts for two-wheeler riders across Pune & PCMC: waterlogging, oil spills, potholes, barricades, and fallen wires.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export const viewport = {
  themeColor: "#050811",
  interactiveWidget: "resizes-content" as const,
};

const themeInitScript = `
(function () {
  try {
    var saved = localStorage.getItem('roadalert-theme');
    var theme = saved === 'light' || saved === 'dark'
      ? saved
      : (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
