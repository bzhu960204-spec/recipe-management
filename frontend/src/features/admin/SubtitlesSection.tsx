import { useEffect, useState } from 'react';
import { Captions, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import {
  useSubtitleSetting,
  useTestYtDlp,
  useUpdateSubtitleSetting,
  useUpdateYtDlp,
  type SubtitleSettingInput,
} from './queries';

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof ApiError ? cause.message : fallback;
}

/** "Get subtitles" on the Import page runs yt-dlp on this server (docs/improvement/designs/youtube-subtitles.md). */
export function SubtitlesSection() {
  const setting = useSubtitleSetting(true);
  const save = useUpdateSubtitleSetting();
  const test = useTestYtDlp();
  const update = useUpdateYtDlp();

  const [path, setPath] = useState('');
  const [useProxy, setUseProxy] = useState(false);
  const [languages, setLanguages] = useState('');
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // Once the admin starts typing, a late-arriving load must not overwrite the form.
  const [dirty, setDirty] = useState(false);

  const data = setting.data;
  useEffect(() => {
    if (!data || dirty) return;
    setPath(data.ytdlpPath ?? '');
    setUseProxy(data.useProxy);
    setLanguages(data.languages.join(', '));
  }, [data, dirty]);

  function edit<T>(set: (value: T) => void, value: T) {
    set(value);
    setDirty(true);
  }

  function payload(): SubtitleSettingInput {
    return { ytdlpPath: path.trim() || null, useProxy, languages };
  }

  function report(result: { ok: boolean; message: string }) {
    setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message });
  }

  const busy = save.isPending || test.isPending || update.isPending;

  return (
    <Card className="p-5">
      <h2 className="mb-1 text-lg font-semibold">Subtitles</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Lets the Import page fetch a YouTube video&apos;s subtitles with{' '}
        <a
          className="underline"
          href="https://github.com/yt-dlp/yt-dlp/releases/latest"
          target="_blank"
          rel="noreferrer"
        >
          yt-dlp
        </a>
        . Download yt-dlp.exe onto this server and enter where it is. Uploaded subtitles are preferred; otherwise
        YouTube&apos;s automatic captions in the spoken language, never a machine translation. YouTube changes often:
        when fetching stops working, update yt-dlp first.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted-foreground sm:col-span-2">
          Path to yt-dlp
          <Input
            className="mt-1"
            value={path}
            onChange={(event) => edit(setPath, event.target.value)}
            placeholder="C:\tools\yt-dlp.exe"
            disabled={data?.pathFromEnvironment}
            title={data?.pathFromEnvironment ? 'Set by an environment variable on the server' : undefined}
          />
        </label>
        <label className="text-xs font-medium text-muted-foreground sm:col-span-2">
          Preferred languages, in order
          <Input
            className="mt-1"
            value={languages}
            onChange={(event) => edit(setLanguages, event.target.value)}
            placeholder="zh-Hans, zh, en"
          />
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            checked={useProxy}
            onChange={(event) => edit(setUseProxy, event.target.checked)}
            className="size-4 accent-[var(--kl-primary)]"
          />
          Connect through the server proxy below
        </label>
      </div>

      {message && (
        <p className={cn('mt-3 text-sm', message.tone === 'ok' ? 'text-muted-foreground' : 'text-destructive')}>
          {message.text}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => {
            setMessage(null);
            save.mutate(payload(), {
              onSuccess: (saved) => {
                setDirty(false);
                setMessage({
                  tone: 'ok',
                  text: saved.ytdlpPath
                    ? 'Saved. The Import page now offers Get subtitles for YouTube links.'
                    : 'Saved. Getting subtitles stays off until a path is set.',
                });
              },
              onError: (cause) => setMessage({ tone: 'error', text: messageOf(cause, 'Could not save the settings') }),
            });
          }}
        >
          {save.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button
          variant="outline"
          disabled={busy || (!path.trim() && !data?.pathFromEnvironment)}
          onClick={() => {
            setMessage(null);
            test.mutate(payload(), {
              onSuccess: report,
              onError: (cause) => setMessage({ tone: 'error', text: messageOf(cause, 'Test failed') }),
            });
          }}
        >
          <Captions />
          {test.isPending ? 'Testing…' : 'Test'}
        </Button>
        <Button
          variant="outline"
          disabled={busy || !data?.ytdlpPath}
          title="Runs yt-dlp -U with the saved settings"
          onClick={() => {
            setMessage(null);
            update.mutate(undefined, {
              onSuccess: report,
              onError: (cause) => setMessage({ tone: 'error', text: messageOf(cause, 'Update failed') }),
            });
          }}
        >
          <RefreshCw className={cn(update.isPending && 'animate-spin')} />
          {update.isPending ? 'Updating…' : 'Update yt-dlp'}
        </Button>
      </div>
    </Card>
  );
}
