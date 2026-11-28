import { Textarea } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import type { Draft } from '@/lib/recipeDraft';
import { Field, Toggle } from './parts';

interface Props {
  draft: Draft;
  patch: (changes: Partial<Draft>) => void;
}

export function NotesTab({ draft, patch }: Props) {
  return (
    <Card className="space-y-4 p-5">
      <Field label="Tips from the source">
        <Textarea
          rows={3}
          placeholder="Substitutions, storage, warnings that came with the recipe"
          value={draft.tips}
          onChange={(event) => patch({ tips: event.target.value })}
        />
      </Field>
      <Field label="My notes">
        <Textarea rows={3} value={draft.notes} onChange={(event) => patch({ notes: event.target.value })} />
      </Field>
      <div>
        <Toggle label="Favourite" checked={draft.favorite} onChange={(checked) => patch({ favorite: checked })} />
      </div>
    </Card>
  );
}
