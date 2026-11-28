import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { JsonImportDialog } from '@/components/JsonImportDialog';
import { pathCandidates, tabForPath, type EditorTab } from '@/lib/fieldPath';
import {
  basicsPatch,
  ingredientKey,
  nextUid,
  numberText,
  text,
  toDraft,
  toIngredientDraft,
  toUpsert,
  videoTimeText,
  type Draft,
  type StepDraft,
} from '@/lib/recipeDraft';
import {
  parseBasics,
  parseIngredients,
  parseSteps,
  type ImportMode,
  type IngredientPayload,
  type StepPayload,
} from '@/lib/sectionImport';
import { cn } from '@/lib/utils';
import type { RecipeUpsert } from '@/lib/types';
import { useCategories } from './queries';
import { BasicsTab } from './form/BasicsTab';
import { IngredientsTab } from './form/IngredientsTab';
import { NotesTab } from './form/NotesTab';
import { AutoSaveIndicator } from './form/parts';
import { StepsTab } from './form/StepsTab';
import { useAutoSave } from './form/useAutoSave';

interface Props {
  initial: RecipeUpsert;
  submitLabel: string;
  pending?: boolean;
  error?: string | null;
  onSubmit: (recipe: RecipeUpsert) => void;
  onCancel: () => void;
  /** When provided (edit mode), the form silently saves on blur without navigating away. */
  onAutoSave?: (recipe: RecipeUpsert) => Promise<void>;
  /** A field path such as `ingredients[2].quantity`: opens its tab, scrolls to it and flashes it. */
  focus?: string | null;
}

const FLASH_MS = 2000;

/**
 * One form serves three jobs: create, edit and correcting an import preview before it is committed.
 * The photo itself is uploaded from the recipe page, because the API needs a saved recipe to attach it to.
 */
const EDITOR_TABS: { id: EditorTab; label: string }[] = [
  { id: 'basics', label: 'Basics' },
  { id: 'ingredients', label: 'Ingredients' },
  { id: 'steps', label: 'Method' },
  { id: 'notes', label: 'Notes' },
];

const JSON_IMPORT_CONFIG: Record<
  'basics' | 'ingredients' | 'steps',
  { title: string; description: string; placeholder: string }
> = {
  basics: {
    title: 'Import basics from JSON',
    description: 'See the "Recipe basics" template for the exact JSON shape.',
    placeholder:
      '{\n  "title": "Shoyu Chicken",\n  "servings": { "amount": 2, "unit": "servings" },\n  "difficulty": "EASY",\n  "category": "chicken"\n}',
  },
  ingredients: {
    title: 'Import ingredients from JSON',
    description: 'See the "Recipe ingredients" template for the exact JSON shape.',
    placeholder:
      '[\n  { "ref": "flour", "name": "flour", "quantity": 0.5, "unit": "cup" },\n  { "name": "salt", "note": "to taste" }\n]',
  },
  steps: {
    title: 'Import method from JSON',
    description: 'See the "Recipe method" template for the exact JSON shape.',
    placeholder:
      '[\n  { "title": "Coat", "instruction": "Dredge in flour.", "uses": ["flour"] },\n  { "instruction": "Fry until golden.", "durationSeconds": 120, "temperatureC": 180 }\n]',
  },
};

export function RecipeForm({
  initial,
  submitLabel,
  pending = false,
  error,
  onSubmit,
  onCancel,
  onAutoSave,
  focus,
}: Props) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [validation, setValidation] = useState<string | null>(null);
  const [tab, setTab] = useState<EditorTab>(() => (focus ? tabForPath(focus) : 'basics'));
  const formRef = useRef<HTMLFormElement>(null);
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(() => new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [jsonImport, setJsonImport] = useState<'basics' | 'ingredients' | 'steps' | null>(null);
  const categories = useCategories();

  const suggestions = useMemo(() => (categories.data ?? []).map((category) => category.name), [categories.data]);

  const { autoStatus, scheduleAutoSave, saveNow } = useAutoSave(draft, initial, onAutoSave);

  // Runs once the tab chosen from `focus` has rendered; the closest existing anchor wins.
  useEffect(() => {
    if (!focus || !formRef.current) return;
    const root = formRef.current;
    const target = pathCandidates(focus)
      .map((path) => root.querySelector<HTMLElement>(`[data-path="${path}"]`))
      .find((element) => element !== null);
    if (!target) return;
    target.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    target.querySelector<HTMLElement>('input, textarea, select')?.focus({ preventScroll: true });
    target.classList.add('kl-flash');
    const timer = window.setTimeout(() => target.classList.remove('kl-flash'), FLASH_MS);
    return () => {
      window.clearTimeout(timer);
      target.classList.remove('kl-flash');
    };
  }, [focus]);

  function patch(changes: Partial<Draft>) {
    setDraft((previous) => ({ ...previous, ...changes }));
  }

  function applyIngredients(payloads: IngredientPayload[], mode: ImportMode) {
    setDraft((previous) => {
      if (mode === 'update') {
        // Replacing the rows breaks step→ingredient links (they point at uids); rebuild them by key.
        const keyByOldUid = new Map(previous.ingredients.map((row) => [row.uid, ingredientKey(row)]));
        const rows = payloads.map(toIngredientDraft);
        const uidByKey = new Map(rows.map((row) => [ingredientKey(row), row.uid]));
        return {
          ...previous,
          ingredients: rows,
          steps: previous.steps.map((step) => ({
            ...step,
            uses: step.uses
              .map((uid) => keyByOldUid.get(uid))
              .map((key) => (key ? uidByKey.get(key) : undefined))
              .filter((uid): uid is string => uid !== undefined),
          })),
        };
      }
      const rows = previous.ingredients.map((row) => ({ ...row }));
      for (const payload of payloads) {
        const key = ingredientKey({ ref: payload.ref ?? null, name: payload.name });
        const index = rows.findIndex((row) => ingredientKey(row) === key);
        const draftRow = toIngredientDraft(payload);
        if (index === -1) rows.push(draftRow);
        else rows[index] = { ...draftRow, uid: rows[index].uid }; // keep uid so step links survive
      }
      return { ...previous, ingredients: rows };
    });
    scheduleAutoSave();
  }

  function applySteps(payloads: StepPayload[], mode: ImportMode) {
    setDraft((previous) => {
      const uidByKey = new Map(previous.ingredients.map((row) => [ingredientKey(row), row.uid]));
      const mapped: StepDraft[] = payloads.map((payload) => ({
        uid: nextUid(),
        section: text(payload.section),
        title: text(payload.title),
        instruction: payload.instruction,
        durationMinutes: payload.durationSeconds == null ? '' : String(Math.round(payload.durationSeconds / 60)),
        temperatureC: numberText(payload.temperatureC),
        videoTime: videoTimeText(payload.videoSeconds),
        uses: (payload.uses ?? [])
          .map((reference) => uidByKey.get(reference.trim().toLowerCase()))
          .filter((uid): uid is string => uid !== undefined),
      }));
      return { ...previous, steps: mode === 'update' ? mapped : [...previous.steps, ...mapped] };
    });
    scheduleAutoSave();
  }

  function handleJsonImport(parsed: unknown, mode: ImportMode): string | null {
    try {
      if (jsonImport === 'basics') {
        patch(basicsPatch(parseBasics(parsed), mode));
        scheduleAutoSave();
      } else if (jsonImport === 'ingredients') {
        applyIngredients(parseIngredients(parsed), mode);
      } else if (jsonImport === 'steps') {
        applySteps(parseSteps(parsed), mode);
      }
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'Could not import that JSON.';
    }
  }

  function toggleSection(id: string) {
    setCollapsedSections((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) {
      setValidation('A title is required.');
      setTab('basics');
      return;
    }
    setValidation(null);
    if (onAutoSave) {
      saveNow();
    } else {
      onSubmit(toUpsert(draft));
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} onBlur={scheduleAutoSave} className="space-y-5">
      {onAutoSave && (
        <div className="sticky top-0 z-20 flex justify-end">
          <AutoSaveIndicator status={autoStatus} invalid={!draft.title.trim()} />
        </div>
      )}
      <div className="flex flex-wrap gap-1 rounded-[var(--radius-control)] border border-border bg-muted/40 p-1">
        {EDITOR_TABS.map((entry) => {
          const active = tab === entry.id;
          const count =
            entry.id === 'ingredients' ? draft.ingredients.length : entry.id === 'steps' ? draft.steps.length : null;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => setTab(entry.id)}
              aria-current={active}
              className={cn(
                'flex-1 whitespace-nowrap rounded-[var(--radius-control)] px-3 py-1.5 text-sm font-medium transition-colors',
                active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {entry.label}
              {count != null && count > 0 && <span className="ml-1.5 text-xs text-muted-foreground">{count}</span>}
            </button>
          );
        })}
      </div>

      {tab === 'basics' && (
        <BasicsTab
          draft={draft}
          patch={patch}
          categorySuggestions={suggestions}
          onImportJson={() => setJsonImport('basics')}
          focus={focus ?? undefined}
        />
      )}

      {tab === 'ingredients' && (
        <IngredientsTab
          draft={draft}
          setDraft={setDraft}
          patch={patch}
          scheduleAutoSave={scheduleAutoSave}
          collapsedSections={collapsedSections}
          onToggleSection={toggleSection}
          pasteImport={{
            open: importOpen,
            setOpen: setImportOpen,
            text: importText,
            setText: setImportText,
            error: importError,
            setError: setImportError,
          }}
          onImportJson={() => setJsonImport('ingredients')}
        />
      )}

      {tab === 'steps' && (
        <StepsTab
          draft={draft}
          setDraft={setDraft}
          patch={patch}
          scheduleAutoSave={scheduleAutoSave}
          onImportJson={() => setJsonImport('steps')}
        />
      )}

      {tab === 'notes' && <NotesTab draft={draft} patch={patch} />}

      {(validation || error) && <p className="text-sm text-destructive">{validation ?? error}</p>}

      <div className="flex flex-wrap gap-2 pb-4">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>

      <JsonImportDialog
        open={jsonImport !== null}
        title={jsonImport ? JSON_IMPORT_CONFIG[jsonImport].title : ''}
        description={jsonImport ? JSON_IMPORT_CONFIG[jsonImport].description : undefined}
        placeholder={jsonImport ? JSON_IMPORT_CONFIG[jsonImport].placeholder : undefined}
        onClose={() => setJsonImport(null)}
        onImport={handleJsonImport}
      />
    </form>
  );
}
