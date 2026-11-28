import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { ExternalLink, Play } from 'lucide-react';
import { youTubeEmbedUrl, youTubeWatchUrl } from '@/lib/youtube';

export interface VideoEmbedHandle {
  /** Jumps to `seconds` and plays, loading the player first if needed. */
  seekTo: (seconds: number) => void;
}

/** No sign of life from the player in this long means YouTube is unreachable (e.g. needs a proxy). */
const LOAD_TIMEOUT_MS = 8000;

/**
 * Click-to-load YouTube player (U4.2). Nothing is requested from YouTube until the cook presses play,
 * so the page never waits on it. Seeking uses the iframe postMessage protocol instead of the IFrame API script.
 */
export function VideoEmbed({
  videoId,
  poster,
  ref,
}: {
  videoId: string;
  poster?: string | null;
  ref?: Ref<VideoEmbedHandle>;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const readyRef = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  /** Last position asked for, so the "Open on YouTube" fallback starts at the same step. */
  const [lastSeconds, setLastSeconds] = useState(0);

  const command = useCallback((func: string, args: unknown[] = []) => {
    iframe.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*');
  }, []);

  const load = useCallback(
    (start: number) => setSrc(youTubeEmbedUrl(videoId, start, window.location.origin)),
    [videoId],
  );

  useImperativeHandle(
    ref,
    () => ({
      seekTo(seconds) {
        setLastSeconds(seconds);
        container.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
        if (!src) {
          load(seconds);
        } else if (readyRef.current) {
          command('seekTo', [seconds, true]);
          command('playVideo');
        } else {
          pendingSeek.current = seconds;
        }
      },
    }),
    [src, load, command],
  );

  // A different recipe's video starts over unloaded.
  useEffect(() => {
    setSrc(null);
    setReady(false);
    setTimedOut(false);
    setLastSeconds(0);
    readyRef.current = false;
    pendingSeek.current = null;
  }, [videoId]);

  useEffect(() => {
    if (!src) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow || readyRef.current) return;
      // Any message from the player means it is up and listening for commands.
      readyRef.current = true;
      setReady(true);
      if (pendingSeek.current !== null) {
        command('seekTo', [pendingSeek.current, true]);
        command('playVideo');
        pendingSeek.current = null;
      }
    };
    // The player only starts talking after it is told someone is listening; repeat until it answers.
    const listen = window.setInterval(() => {
      if (readyRef.current) window.clearInterval(listen);
      else iframe.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: videoId }), '*');
    }, 500);
    const timeout = window.setTimeout(() => setTimedOut(!readyRef.current), LOAD_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    return () => {
      window.clearInterval(listen);
      window.clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
    };
  }, [src, videoId, command]);

  return (
    <div
      ref={container}
      className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-black"
    >
      {src ? (
        <iframe
          ref={iframe}
          src={src}
          title="Recipe video"
          className="absolute inset-0 size-full"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        />
      ) : (
        <button
          type="button"
          onClick={() => load(0)}
          className="group absolute inset-0 grid place-items-center text-white"
          aria-label="Play the video"
        >
          {poster ? (
            <img src={poster} alt="" className="absolute inset-0 size-full object-cover opacity-70" loading="lazy" />
          ) : (
            <span className="absolute inset-0 bg-gradient-to-br from-neutral-700 to-neutral-900" />
          )}
          <span className="relative flex flex-col items-center gap-2">
            <span className="grid size-16 place-items-center rounded-full bg-red-600 shadow-lg transition-transform group-hover:scale-105">
              <Play className="size-7 fill-current" />
            </span>
            <span className="text-sm font-medium drop-shadow">Play video · loads from YouTube</span>
          </span>
        </button>
      )}

      {src && timedOut && !ready && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-4 text-center text-sm text-white">
          <div className="space-y-2">
            <p>Couldn't load the video (you may need a proxy).</p>
            <a
              href={youTubeWatchUrl(videoId, lastSeconds)}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 underline"
            >
              <ExternalLink className="size-4" />
              Open on YouTube
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
