import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AuthorPress Studio — Independent Static Publishing Workspace",
  description:
    "Write Markdown, configure AuthorPress YAML via schema-driven GUIs, customize CSS, strip EXIF locally, and publish to your own CDN.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-amber-500/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
