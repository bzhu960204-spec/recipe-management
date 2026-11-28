import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { Select } from '@/components/ui/input';
import type { TemplateSummary } from '@/lib/types';

interface Props {
  active: TemplateSummary[];
  selectedId: number | undefined;
  onChoose: (id: number) => void;
}

/** The template dropdown plus a link to read it, used by both ways of importing. */
export function TemplatePicker({ active, selectedId, onChoose }: Props) {
  return (
    <>
      <Select
        aria-label="Template"
        className="min-w-0 flex-1 sm:max-w-xs"
        value={selectedId ?? ''}
        onChange={(event) => onChoose(Number(event.target.value))}
        disabled={active.length === 0}
      >
        {active.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.name}
          </option>
        ))}
      </Select>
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
    </>
  );
}
