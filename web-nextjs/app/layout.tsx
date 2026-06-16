import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Groq Code Companion",
  description:
    "A high-performance coding assistant powered by Groq's lightning-fast inference. Built for developers and engineers.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ink-950 text-gray-100 antialiased">
        {children}
      </body>
    </html>
  );
}
