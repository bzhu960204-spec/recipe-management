import { useMemo, type Dispatch, type SetStateAction } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ClipboardPaste, FileJson, Plus } from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import { parseIngredientImport } from '@/lib/ingredientImport';
import {
  groupIngredients,
  insertAfter,
  move,
  moveRowBetweenGroups,
  newIngredient,
  type Draft,
  type IngredientDraft,
  type IngredientGroup,
} from '@/lib/recipeDraft';
import { SectionHeader, SortableIngredientRow } from './parts';

/** Paste-import panel state lives in the parent so it survives switching tabs. */
export interface PasteImportState {
  open: boolean;
  setOpen: Dispatch<SetStateAction<boolean>>;
  text: string;
  setText: (text: string) => void;
  error: string | null;
  setError: (error: string | null) => void;
}

interface Props {
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  patch: (changes: Partial<Draft>) => void;
  scheduleAutoSave: () => void;
  collapsedSections: Set<string>;
  onToggleSection: (id: string) => void;
  pasteImport: PasteImportState;
  onImportJson: () => void;
}

export function IngredientsTab({
  draft,
  setDraft,
  patch,
  scheduleAutoSave,
  collapsedSections,
  onToggleSection,
  pasteImport,
  onImportJson,
}: Props) {
  const {
    open: importOpen,
    setOpen: setImportOpen,
    text: importText,
    setText: setImportText,
    error: importError,
    setError: setImportError,
  } = pasteImport;

  const ingredientGroups = useMemo(() => groupIngredients(draft.ingredients), [draft.ingredients]);

  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function patchIngredient(uid: string, changes: Partial<IngredientDraft>) {
    setDraft((previous) => ({
      ...previous,
      ingredients: previous.ingredients.map((row) => (row.uid === uid ? { ...row, ...changes } : row)),
    }));
  }

  function updateIngredientGroups(mutate: (groups: IngredientGroup[]) => IngredientGroup[]) {
    setDraft((previous) => ({
      ...previous,
      ingredients: mutate(groupIngredients(previous.ingredients)).flatMap((group) => group.rows),
    }));
  }

  function addIngredientToSection(key: string) {
    updateIngredientGroups((groups) => {
      const row = { ...newIngredient(), section: key };
      const group = groups.find((entry) => entry.key === key);
      if (group) group.rows = [...group.rows, row];
      else groups.push({ key, rows: [row] });
      return groups;
    });
  }

  function insertIngredientAfter(key: string, index: number) {
    updateIngredientGroups((groups) =>
      groups.map((group) =>
        group.key === key
          ? { ...group, rows: insertAfter(group.rows, index, { ...newIngredient(), section: key }) }
          : group,
      ),
    );
  }

  function handleIngredientDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    updateIngredientGroups((groups) => moveRowBetweenGroups(groups, String(active.id), String(over.id)));
    scheduleAutoSave();
  }

  function moveIngredientSection(from: number, to: number) {
    updateIngredientGroups((groups) => move(groups, from, to));
  }

  function renameIngredientSection(oldKey: string, name: string) {
    setDraft((previous) => ({
      ...previous,
      ingredients: previous.ingredients.map((row) => (row.section === oldKey ? { ...row, section: name } : row)),
    }));
  }

  function removeIngredient(uid: string) {
    setDraft((previous) => ({
      ...previous,
      ingredients: previous.ingredients.filter((row) => row.uid !== uid),
      steps: previous.steps.map((step) => ({
        ...step,
        uses: step.uses.filter((used) => used !== uid),
      })),
    }));
  }

  function runIngredientImport() {
    const parsed = parseIngredientImport(importText);
    if (parsed.length === 0) {
      setImportError('No ingredients found — check the format.');
      return;
    }
    updateIngredientGroups((groups) => {
      for (const row of parsed) {
        const draftRow: IngredientDraft = { ...newIngredient(), ...row };
        const group = groups.find((entry) => entry.key === row.section);
        if (group) group.rows = [...group.rows, draftRow];
        else groups.push({ key: row.section, rows: [draftRow] });
      }
      return groups;
    });
    setImportText('');
    setImportError(null);
    setImportOpen(false);
    scheduleAutoSave();
  }

  return (
    <Card className="p-5">
      <SectionHeader
        title="Ingredients"
        hint="Leave the amount empty for things like salt to taste."
        onAdd={() => patch({ ingredients: [...draft.ingredients, newIngredient()] })}
        extra={
          <>
            <Button type="button" variant="ghost" size="sm" onClick={onImportJson}>
              <FileJson />
              Import JSON
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setImportOpen((open) => !open)}>
              <ClipboardPaste />
              Paste import
            </Button>
          </>
        }
      />

      {importOpen && (
        <Card className="mb-3 space-y-2 border-dashed p-3">
          <p className="text-xs text-muted-foreground">
            One line per ingredient. Start a line with <code className="rounded bg-muted px-1">#</code> for a section.
            The amount can be a fraction or range (<code className="rounded bg-muted px-1">1/2</code>,{' '}
            <code className="rounded bg-muted px-1">1~2</code>) or a Chinese number before a unit (
            <code className="rounded bg-muted px-1">两大勺</code>, <code className="rounded bg-muted px-1">半个</code>);
            put a note in (parentheses); end a line with <code className="rounded bg-muted px-1">?</code> to mark it
            optional.
          </p>
          <Textarea
            rows={6}
            value={importText}
            onChange={(event) => {
              setImportText(event.target.value);
              setImportError(null);
            }}
            placeholder={'# Coating\n1/2 cup flour\n1 tsp baking powder\nsalt'}
          />
          {importError && <p className="text-xs text-destructive">{importError}</p>}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={runIngredientImport}
              disabled={!importText.trim()}
            >
              Import
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setImportOpen(false);
                setImportError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </Card>
      )}

      {draft.ingredients.length === 0 && <p className="py-4 text-sm text-muted-foreground">No ingredients yet.</p>}

      <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleIngredientDragEnd}>
        <div className="space-y-3">
          {ingredientGroups.map((group, groupIndex) => {
            const sectionId = group.rows[0].uid;
            const collapsed = collapsedSections.has(sectionId);
            return (
              <section key={sectionId} className="overflow-hidden rounded-[var(--radius-card)] border border-border">
                <header className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/40 px-3 py-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={collapsed ? 'Expand section' : 'Collapse section'}
                    onClick={() => onToggleSection(sectionId)}
                  >
                    {collapsed ? <ChevronRight /> : <ChevronDown />}
                  </Button>
                  <Input
                    value={group.key}
                    onChange={(event) => renameIngredientSection(group.key, event.target.value)}
                    placeholder="Ungrouped"
                    className="h-8 flex-1 font-medium sm:max-w-[16rem]"
                  />
                  <span className="text-xs text-muted-foreground">
                    {group.rows.length} {group.rows.length === 1 ? 'item' : 'items'}
                  </span>
                  <div className="ml-auto flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Move section up"
                      disabled={groupIndex === 0}
                      onClick={() => moveIngredientSection(groupIndex, groupIndex - 1)}
                    >
                      <ArrowUp />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Move section down"
                      disabled={groupIndex === ingredientGroups.length - 1}
                      onClick={() => moveIngredientSection(groupIndex, groupIndex + 1)}
                    >
                      <ArrowDown />
                    </Button>
                    <Button type="button" variant="outline" size="sm" onClick={() => addIngredientToSection(group.key)}>
                      <Plus />
                      Add
                    </Button>
                  </div>
                </header>

                {!collapsed && (
                  <SortableContext items={group.rows.map((row) => row.uid)} strategy={verticalListSortingStrategy}>
                    <ul className="space-y-3 p-3">
                      {group.rows.map((ingredient, index) => (
                        <SortableIngredientRow
                          key={ingredient.uid}
                          ingredient={ingredient}
                          path={`ingredients[${draft.ingredients.indexOf(ingredient)}]`}
                          onPatch={(changes) => patchIngredient(ingredient.uid, changes)}
                          onInsert={() => insertIngredientAfter(group.key, index)}
                          onRemove={() => removeIngredient(ingredient.uid)}
                        />
                      ))}
                    </ul>
                  </SortableContext>
                )}
              </section>
            );
          })}
        </div>
      </DndContext>
    </Card>
  );
}
