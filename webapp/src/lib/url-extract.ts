import dns from 'node:dns/promises';
import net from 'node:net';
import { draftNarrationFromText, type DraftScriptResult } from './script-draft';
import type { ShortDuration } from './types';

const MAX_BYTES = 1_500_000;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127) ||
    a >= 224
  );
}

function isPrivateIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isPrivateIpv4(ip);
  if (family === 6) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80:')) return true;
    if (low.startsWith('::ffff:')) return isPrivateIpv4(low.slice(7));
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Local or internal hostnames are not allowed.');
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error('Private or loopback IP addresses are blocked.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true, verbatim: true });
  if (!records.length) {
    throw new Error('Could not resolve hostname.');
  }
  for (const r of records) {
    if (isPrivateIp(r.address)) {
      throw new Error('Target URL resolves to a private or restricted IP address.');
    }
  }
  return parsed;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    });
}

function extractReadableContent(html: string): { title: string; text: string } {
  const titleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeEntities(titleMatch?.[1] || '').replace(/\s+/g, ' ').trim();

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
  const desc = decodeEntities(descMatch?.[1] || '').replace(/\s+/g, ' ').trim();

  const articleMatch =
    html.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    html.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  const scoped = articleMatch?.[1] || html;

  const cleaned = scoped
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ');

  const paragraphs = Array.from(cleaned.matchAll(/<(p|li|h2|h3)[^>]*>([\s\S]*?)<\/\1>/gi))
    .map((m) => decodeEntities(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
    .filter((t) => t.length >= 28);

  const combined = paragraphs.length >= 2
    ? [desc, ...paragraphs].filter(Boolean).join(' ')
    : [desc, decodeEntities(cleaned.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()]
        .filter(Boolean)
        .join(' ');

  return { title, text: combined.slice(0, 18_000) };
}

export interface ExtractedUrlResult extends DraftScriptResult {
  sourceUrl: string;
  excerpt: string;
}

export async function fetchAndDraftFromUrl(
  rawUrl: string,
  duration: ShortDuration,
): Promise<ExtractedUrlResult> {
  let current = await assertSafePublicUrl(rawUrl.trim());
  let response: Response | null = null;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'FacelessShortsStudio/1.0 (+article-to-script)',
          Accept: 'text/html, text/plain;q=0.9',
        },
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (!loc) throw new Error('Redirect response missing location header.');
        if (hop === MAX_REDIRECTS) throw new Error('Too many redirects.');
        current = await assertSafePublicUrl(new URL(loc, current).toString());
        continue;
      }
      if (!res.ok) {
        throw new Error(`Remote page returned HTTP ${res.status}.`);
      }
      response = res;
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  if (!response) throw new Error('Could not fetch target URL.');

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('text/html') && !contentType.includes('text/plain')) {
    throw new Error('URL must return an HTML page or plain text document.');
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty response body.');

  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total > MAX_BYTES ? MAX_BYTES : total);
  let offset = 0;
  for (const c of chunks) {
    const slice = offset + c.byteLength > merged.byteLength ? c.subarray(0, merged.byteLength - offset) : c;
    merged.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= merged.byteLength) break;
  }
  const body = new TextDecoder('utf-8', { fatal: false }).decode(merged);

  const extracted = contentType.includes('text/plain')
    ? { title: current.hostname, text: body.slice(0, 18_000) }
    : extractReadableContent(body);

  if (extracted.text.length < 40) {
    throw new Error('Could not extract enough readable text from that URL.');
  }

  const draft = draftNarrationFromText(
    extracted.title || current.hostname,
    extracted.text,
    duration,
  );

  return {
    ...draft,
    sourceUrl: current.toString(),
    excerpt: extracted.text.slice(0, 280),
  };
}
