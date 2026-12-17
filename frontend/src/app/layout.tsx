import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MentorConnect | Learn Together",
  description: "A collaborative mentoring workspace with sessions, live code, chat and video.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
