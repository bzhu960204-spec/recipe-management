import { AlertTriangle, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/primitives';
import { defaultChoice, enabledChoice, type ImportChoice } from '@/lib/importPlan';
import type { ImportPreview, ImportPreviewItem, RecipeUpsert } from '@/lib/types';
import { PreviewItem } from './PreviewItem';

export interface EditingState {
  index: number;
  focus: string | null;
}

interface Props {
  preview: ImportPreview;
  choices: Map<number, ImportChoice>;
  onChoices: (choices: Map<number, ImportChoice>) => void;
  expanded: Set<number>;
  onToggleExpanded: (index: number) => void;
  editing: EditingState | null;
  onEditing: (editing: EditingState | null) => void;
  onApply: (index: number, recipe: RecipeUpsert) => void;
  saving: boolean;
  onSave: () => void;
}

/** Step ③: review every recipe, decide what happens to each, then save the selected ones. */
export function PreviewList({
  preview,
  choices,
  onChoices,
  expanded,
  onToggleExpanded,
  editing,
  onEditing,
  onApply,
  saving,
  onSave,
}: Props) {
  const choiceOf = (item: ImportPreviewItem) => choices.get(item.index) ?? defaultChoice(item);
  const selectedCount = preview.items.filter((item) => choiceOf(item).kind !== 'skip').length;
  const warningCount = preview.items.reduce((total, item) => total + item.warnings.length, 0);
  const duplicateCount = preview.items.filter((item) => item.duplicates.length > 0).length;

  function setAll(on: boolean) {
    onChoices(
      new Map(preview.items.map((item) => [item.index, on ? enabledChoice(item) : ({ kind: 'skip' } as const)])),
    );
  }

  function setChoice(index: number, choice: ImportChoice) {
    const next = new Map(choices);
    next.set(index, choice);
    onChoices(next);
  }

  return (
    <section className="mt-6">
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold">
          {preview.recipeCount} {preview.recipeCount === 1 ? 'recipe' : 'recipes'}
        </h2>
        {warningCount > 0 && (
          <Chip>
            <AlertTriangle />
            {warningCount} {warningCount === 1 ? 'warning' : 'warnings'}
          </Chip>
        )}
        {duplicateCount > 0 && (
          <Chip>
            <Copy />
            {duplicateCount} possible {duplicateCount === 1 ? 'duplicate' : 'duplicates'}
          </Chip>
        )}
        {preview.items.length > 1 && (
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
              Select all
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setAll(false)}>
              Select none
            </Button>
          </span>
        )}
        <Button
          variant="primary"
          className="ml-auto"
          onClick={onSave}
          disabled={saving || editing !== null || selectedCount === 0}
        >
          {saving ? 'Saving…' : `Save ${selectedCount} selected`}
        </Button>
      </header>

      <ul className="space-y-3">
        {preview.items.map((item) => (
          <li key={item.index}>
            <PreviewItem
              item={item}
              choice={choiceOf(item)}
              onChoice={(choice) => setChoice(item.index, choice)}
              enabledChoice={enabledChoice(item)}
              expanded={expanded.has(item.index)}
              onToggleExpanded={() => onToggleExpanded(item.index)}
              editFocus={editing?.index === item.index ? editing.focus : undefined}
              onEdit={(focus) => onEditing({ index: item.index, focus })}
              onApply={(recipe) => onApply(item.index, recipe)}
              onCancelEdit={() => onEditing(null)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
