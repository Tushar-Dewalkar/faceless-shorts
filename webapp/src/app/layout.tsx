import type { Metadata, Viewport } from 'next';
import './globals.css';

const SITE_URL = 'https://faceless-shorts-studio-rose.vercel.app';
const TITLE = 'Faceless Shorts Studio — Autonomous URL-to-Video Engine';
const DESCRIPTION =
  'Turn any article, changelog, or topic into a word-synced vertical video using Next.js 16, Postgres SKIP LOCKED queues, local Kokoro TTS, Whisper timing, headless Chrome, and automated FFmpeg QA.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: 'website',
    url: SITE_URL,
    siteName: 'Faceless Shorts Studio',
    title: TITLE,
    description: DESCRIPTION,
    images: [
      {
        url: '/og.png',
        width: 1200,
        height: 630,
        alt: 'Faceless Shorts Studio live showcase with Worker Online telemetry and render metrics',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
    images: ['/og.png'],
  },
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
