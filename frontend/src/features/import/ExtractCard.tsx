import { useEffect, useRef, useState } from 'react';
import { ClipboardCopy, Sparkles, Square } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import type { ImportExtractResult } from '@/lib/types';
import { cancelExtraction, extractRecipes, newRequestId } from './queries';
import { TemplatePicker } from './TemplatePicker';
import { useImportTemplate } from './useImportTemplate';

/** Matches the server's limit (ImportExtractService.MAX_TEXT_CHARS): about an hour of subtitles. */
export const MAX_TEXT_CHARS = 100_000;

interface Props {
  model?: string | null;
  onResult: (result: ImportExtractResult) => void;
  /** Puts the model's unreadable answer into the paste box, to be fixed by hand. */
  onUseReply: (reply: string) => void;
  /** Switches to copying the prompt for an external LLM. */
  onUseExternal: () => void;
}

interface Running {
  requestId: string;
  controller: AbortController;
  startedAt: number;
}

/** Step ① with an LLM set up: paste the source text and let the server's model turn it into JSON. */
export function ExtractCard({ model, onResult, onUseReply, onUseExternal }: Props) {
  const { active, selectedId, choose } = useImportTemplate();
  const [text, setText] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [running, setRunning] = useState<Running | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<{ message: string; reply?: string } | null>(null);
  const runningRef = useRef<Running | null>(null);

  useEffect(() => {
    if (!running) return;
    setSeconds(0);
    const timer = window.setInterval(() => setSeconds(Math.floor((Date.now() - running.startedAt) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  // Leaving the page stops the model too, instead of letting it run on for nobody.
  useEffect(
    () => () => {
      const current = runningRef.current;
      if (current) {
        current.controller.abort();
        void cancelExtraction(current.requestId);
      }
    },
    [],
  );

  const tooLong = text.length > MAX_TEXT_CHARS;

  async function extract() {
    if (selectedId === undefined || !text.trim() || tooLong) return;
    const current: Running = { requestId: newRequestId(), controller: new AbortController(), startedAt: Date.now() };
    runningRef.current = current;
    setRunning(current);
    setError(null);
    try {
      const result = await extractRecipes(
        { templateId: selectedId, text, sourceUrl: sourceUrl.trim() || null, requestId: current.requestId },
        current.controller.signal,
      );
      onResult(result);
    } catch (cause) {
      if (current.controller.signal.aborted) return;
      if (cause instanceof ApiError) {
        const reply = typeof cause.body?.reply === 'string' ? cause.body.reply : undefined;
        setError({ message: cause.message, reply });
      } else {
        setError({ message: 'Could not reach the server.' });
      }
    } finally {
      if (runningRef.current === current) {
        runningRef.current = null;
        setRunning(null);
      }
    }
  }

  function cancel() {
    const current = runningRef.current;
    if (!current) return;
    runningRef.current = null;
    setRunning(null);
    current.controller.abort();
    void cancelExtraction(current.requestId);
    toast('Extraction cancelled');
  }

  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">① Paste the source</h2>
        <Button variant="ghost" size="sm" onClick={onUseExternal} disabled={running !== null}>
          <ClipboardCopy />
          Use an external LLM
        </Button>
      </div>
      <Textarea
        rows={8}
        aria-label="Source text"
        className="mt-2 text-sm"
        placeholder="Paste video subtitles, a web page's text or your own notes…"
        value={text}
        onChange={(event) => setText(event.target.value)}
        disabled={running !== null}
      />
      <p className={tooLong ? 'mt-1 text-xs text-destructive' : 'mt-1 text-xs text-muted-foreground'}>
        {text.length.toLocaleString('en')} / {MAX_TEXT_CHARS.toLocaleString('en')} characters
        {tooLong && ' · too long, cut the intro, outro or sponsor segments'}
      </p>
      <Input
        aria-label="Source link"
        className="mt-2"
        placeholder="Source link (optional), e.g. https://youtu.be/…"
        value={sourceUrl}
        onChange={(event) => setSourceUrl(event.target.value)}
        disabled={running !== null}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <TemplatePicker active={active} selectedId={selectedId} onChoose={choose} />
        {running ? (
          <>
            <Button variant="primary" disabled>
              <Sparkles />
              Extracting… {seconds}s
            </Button>
            <Button variant="outline" onClick={cancel}>
              <Square />
              Cancel
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            onClick={() => void extract()}
            disabled={selectedId === undefined || !text.trim() || tooLong}
          >
            <Sparkles />
            Extract
          </Button>
        )}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        The text is sent to {model ? <span className="font-medium">{model}</span> : 'the model'} set up under Settings →
        LLM.
      </p>

      {error && (
        <div className="mt-3 rounded-[var(--radius-control)] border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <p className="text-destructive">{error.message}</p>
          {error.reply && (
            <>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">
                {error.reply}
              </pre>
              <Button variant="outline" size="sm" className="mt-2" onClick={() => onUseReply(error.reply!)}>
                Put the answer in the paste box
              </Button>
            </>
          )}
        </div>
      )}
    </Card>
  );
}
