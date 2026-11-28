import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import { useTemplate, useTemplates } from '../templates/queries';

const TEMPLATE_KEY = 'kl.import.templateId';
const DEFAULT_SLUG = 'recipe-extraction';

/** Step ①: copy the extraction prompt without leaving the page. */
export function PromptCard() {
  const templates = useTemplates();
  const [chosenId, setChosenId] = useState<number | null>(() => Number(localStorage.getItem(TEMPLATE_KEY)) || null);

  const active = (templates.data ?? []).filter((template) => !template.archived);
  const selectedId =
    active.find((template) => template.id === chosenId)?.id ??
    active.find((template) => template.slug === DEFAULT_SLUG)?.id ??
    active[0]?.id;
  const template = useTemplate(selectedId);
  const prompt = template.data?.version.schema ?? null;

  function choose(id: number) {
    setChosenId(id);
    localStorage.setItem(TEMPLATE_KEY, String(id));
  }

  async function copy() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success('Prompt copied. Paste it into your LLM and add the transcript.');
    } catch {
      toast.error('Could not reach the clipboard. Open the template and copy it from there.');
    }
  }

  return (
    <Card className="p-4">
      <h2 className="text-sm font-semibold">① Get the prompt</h2>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Select
          aria-label="Template"
          className="min-w-0 flex-1 sm:max-w-xs"
          value={selectedId ?? ''}
          onChange={(event) => choose(Number(event.target.value))}
          disabled={active.length === 0}
        >
          {active.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </Select>
        <Button variant="primary" onClick={() => void copy()} disabled={!prompt}>
          <Copy />
          Copy prompt
        </Button>
        {selectedId !== undefined && (
          <Link
            to="/templates"
            state={{ templateId: selectedId }}
            className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            <ExternalLink className="size-3.5" />
            View
          </Link>
        )}
      </div>
    </Card>
  );
}
