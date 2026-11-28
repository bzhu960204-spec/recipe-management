import { Copy, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { TemplatePicker } from './TemplatePicker';
import { useImportTemplate } from './useImportTemplate';

interface Props {
  /** Present when built-in extraction is set up: goes back to it. */
  onUseBuiltIn?: () => void;
}

/** Step ①: copy the extraction prompt without leaving the page, for an external LLM. */
export function PromptCard({ onUseBuiltIn }: Props) {
  const { active, selectedId, choose, prompt } = useImportTemplate();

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
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">① Get the prompt</h2>
        {onUseBuiltIn && (
          <Button variant="ghost" size="sm" onClick={onUseBuiltIn}>
            <Sparkles />
            Extract here instead
          </Button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <TemplatePicker active={active} selectedId={selectedId} onChoose={choose} />
        <Button variant="primary" onClick={() => void copy()} disabled={!prompt}>
          <Copy />
          Copy prompt
        </Button>
      </div>
    </Card>
  );
}
