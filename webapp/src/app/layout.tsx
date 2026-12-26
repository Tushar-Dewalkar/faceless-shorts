import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Faceless Shorts Studio — Autonomous URL-to-Video Engine',
  description:
    'Turn any article, changelog, or topic into a word-synced vertical video using Next.js 16, Postgres SKIP LOCKED queues, local Kokoro TTS, Whisper timing, headless Chrome, and automated FFmpeg QA.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#0b0f19',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
