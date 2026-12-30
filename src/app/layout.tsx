import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/vazirmatn";
import "@fontsource/lalezar/arabic-400.css";
import "@fontsource/lalezar/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "آتش‌بار | بازی تاکتیکی موشک و پهپاد",
  description: "بازی سه‌بعدی تاکتیکی: سکو بچینید، موشک و پهپاد انتخاب کنید و پدافند دشمن را از کار بیندازید.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#161814",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
