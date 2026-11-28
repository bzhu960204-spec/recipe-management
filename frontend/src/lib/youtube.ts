/** Extracts the 11-character video id from the common YouTube URL shapes, or null when not YouTube. */
export function youTubeVideoId(url?: string | null): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    return null;
  }
  let host = parsed.hostname.toLowerCase();
  if (host.startsWith('www.')) host = host.slice(4);
  const path = parsed.pathname;

  let candidate: string | null = null;
  if (host === 'youtu.be') {
    candidate = path.replace(/^\//, '');
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (path === '/watch') candidate = parsed.searchParams.get('v');
    else if (path.startsWith('/shorts/')) candidate = path.slice('/shorts/'.length);
    else if (path.startsWith('/embed/')) candidate = path.slice('/embed/'.length);
    else if (path.startsWith('/live/')) candidate = path.slice('/live/'.length);
  }
  if (!candidate) return null;
  const slash = candidate.indexOf('/');
  if (slash >= 0) candidate = candidate.slice(0, slash);
  return /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

export function isYouTubeUrl(url?: string | null): boolean {
  return youTubeVideoId(url) !== null;
}

/** Watch link that starts at `seconds`; on a phone it usually opens the YouTube app. */
export function youTubeWatchUrl(videoId: string, seconds = 0): string {
  const start = Math.max(0, Math.floor(seconds));
  return start > 0 ? `https://youtu.be/${videoId}?t=${start}` : `https://youtu.be/${videoId}`;
}

/** Privacy-enhanced embed with the JS API on, so the page can seek it via postMessage. */
export function youTubeEmbedUrl(videoId: string, startSeconds: number, origin: string): string {
  const params = new URLSearchParams({
    enablejsapi: '1',
    autoplay: '1',
    playsinline: '1',
    rel: '0',
    origin,
  });
  if (startSeconds > 0) params.set('start', String(Math.floor(startSeconds)));
  return `https://www.youtube-nocookie.com/embed/${videoId}?${params.toString()}`;
}

/** "135", "2:15" or "1:02:03" to seconds; null for blank or anything else. */
export function parseVideoTime(text: string | null | undefined): number | null {
  const trimmed = text?.trim() ?? '';
  if (!/^\d+(:\d{1,2}){0,2}$/.test(trimmed)) return null;
  const parts = trimmed.split(':').map(Number);
  if (parts.slice(1).some((part) => part >= 60)) return null;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

/** 135 → "2:15", 3723 → "1:02:03". */
export function formatVideoTime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}
