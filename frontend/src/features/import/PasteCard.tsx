import { useRef, useState, type ClipboardEvent } from 'react';
import { ClipboardPaste, FileJson, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import { extractJson } from '@/lib/jsonClean';

interface Props {
  /** Defaults to the external-LLM wording; built-in extraction fills the box itself. */
  title?: string;
  text: string;
  onTextChange: (text: string) => void;
  busy: boolean;
  error: string | null;
  onError: (message: string | null) => void;
  onPreview: (payload: unknown) => void;
  onFile: (file: File) => void;
}

const NOT_JSON = 'That is not valid JSON. Check for a trailing comma or a missing bracket.';

/**
 * Step ②: paste the model's answer. A paste that replaces the whole box (or the clipboard button)
 * is cleaned and previewed straight away; typing still waits for the Preview button.
 */
export function PasteCard({
  title = '② Paste the result',
  text,
  onTextChange,
  busy,
  error,
  onError,
  onPreview,
  onFile,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [cleaned, setCleaned] = useState(false);

  function run(raw: string) {
    onError(null);
    setCleaned(false);
    const extracted = extractJson(raw);
    if (!extracted) {
      onError(raw.trim() ? 'No JSON object or array found in that text.' : 'Paste some JSON first.');
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(extracted.json);
    } catch {
      onError(NOT_JSON);
      return;
    }
    onTextChange(extracted.json);
    setCleaned(extracted.cleaned);
    onPreview(parsed);
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const box = event.currentTarget;
    const replacesEverything = box.selectionStart === 0 && box.selectionEnd === box.value.length;
    if (!replacesEverything) return;
    const pasted = event.clipboardData.getData('text');
    if (!pasted.trim()) return;
    event.preventDefault();
    onTextChange(pasted);
    run(pasted);
  }

  async function pasteFromClipboard() {
    let pasted: string;
    try {
      pasted = await navigator.clipboard.readText();
    } catch {
      onError('Clipboard access was blocked. Paste into the box instead.');
      return;
    }
    onTextChange(pasted);
    run(pasted);
  }

  return (
    <Card className="p-4">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <Textarea
        rows={10}
        aria-label="Recipe JSON"
        className="font-mono text-xs"
        placeholder='Paste the model output here, code fences and all: { "title": "Shoyu Chicken", ... }'
        value={text}
        onPaste={handlePaste}
        onChange={(event) => {
          onTextChange(event.target.value);
          setCleaned(false);
        }}
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => run(text)} disabled={!text.trim() || busy}>
          <FileJson />
          {busy ? 'Checking…' : 'Preview'}
        </Button>
        <Button variant="outline" onClick={() => void pasteFromClipboard()} disabled={busy}>
          <ClipboardPaste />
          Paste from clipboard
        </Button>
        <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={busy}>
          <Upload />
          Upload .json
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              onError(null);
              setCleaned(false);
              onFile(file);
            }
            event.target.value = '';
          }}
        />
      </div>

      {cleaned && !error && <p className="mt-3 text-xs text-muted-foreground">Removed the text around the JSON.</p>}
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
    </Card>
  );
}
