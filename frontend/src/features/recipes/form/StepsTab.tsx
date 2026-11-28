import type { Dispatch, SetStateAction } from 'react';
import { FileJson } from 'lucide-react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { Card, Chip } from '@/components/ui/primitives';
import { insertAfter, newStep, type Draft, type StepDraft } from '@/lib/recipeDraft';
import { cn } from '@/lib/utils';
import { parseVideoTime } from '@/lib/youtube';
import { Field, RowActions, SectionHeader, SortableRow } from './parts';

function videoTimeInvalid(value: string): boolean {
  return value.trim() !== '' && parseVideoTime(value) === null;
}

interface Props {
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  patch: (changes: Partial<Draft>) => void;
  scheduleAutoSave: () => void;
  onImportJson: () => void;
}

export function StepsTab({ draft, setDraft, patch, scheduleAutoSave, onImportJson }: Props) {
  const dndSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function patchStep(uid: string, changes: Partial<StepDraft>) {
    setDraft((previous) => ({
      ...previous,
      steps: previous.steps.map((row) => (row.uid === uid ? { ...row, ...changes } : row)),
    }));
  }

  function handleStepDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setDraft((previous) => {
      const from = previous.steps.findIndex((row) => row.uid === active.id);
      const to = previous.steps.findIndex((row) => row.uid === over.id);
      if (from === -1 || to === -1) return previous;
      return { ...previous, steps: arrayMove(previous.steps, from, to) };
    });
    scheduleAutoSave();
  }

  return (
    <Card className="p-5">
      <SectionHeader
        title="Method"
        hint="Tick the ingredients a step uses to show their scaled amounts in Cook Mode."
        onAdd={() => patch({ steps: [...draft.steps, newStep()] })}
        extra={
          <Button type="button" variant="ghost" size="sm" onClick={onImportJson}>
            <FileJson />
            Import JSON
          </Button>
        }
      />

      {draft.steps.length === 0 && <p className="py-4 text-sm text-muted-foreground">No steps yet.</p>}

      <DndContext sensors={dndSensors} collisionDetection={closestCenter} onDragEnd={handleStepDragEnd}>
        <SortableContext items={draft.steps.map((row) => row.uid)} strategy={verticalListSortingStrategy}>
          <ol className="space-y-3">
            {draft.steps.map((step, index) => (
              <SortableRow key={step.uid} id={step.uid} path={`steps[${index}]`}>
                {(handle) => (
                  <>
                    <div className="mb-2 flex items-center gap-2">
                      {handle}
                      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
                        {index + 1}
                      </span>
                      <Input
                        value={step.title}
                        onChange={(event) => patchStep(step.uid, { title: event.target.value })}
                        placeholder="Optional step title"
                        className="h-9"
                      />
                    </div>

                    <Textarea
                      rows={3}
                      value={step.instruction}
                      onChange={(event) => patchStep(step.uid, { instruction: event.target.value })}
                      placeholder="Combine everything and simmer for 20 minutes."
                    />

                    <div className="mt-2 grid gap-2 sm:grid-cols-4">
                      <Field label="Timer (min)" compact path={`steps[${index}].durationSeconds`}>
                        <Input
                          type="number"
                          min={0}
                          step="any"
                          value={step.durationMinutes}
                          onChange={(event) => patchStep(step.uid, { durationMinutes: event.target.value })}
                        />
                      </Field>
                      <Field label="Temperature (°C)" compact path={`steps[${index}].temperatureC`}>
                        <Input
                          type="number"
                          step="any"
                          value={step.temperatureC}
                          onChange={(event) => patchStep(step.uid, { temperatureC: event.target.value })}
                        />
                      </Field>
                      <Field label="Section" compact path={`steps[${index}].section`}>
                        <Input
                          value={step.section}
                          onChange={(event) => patchStep(step.uid, { section: event.target.value })}
                        />
                      </Field>
                      <Field
                        label="Video time (m:ss)"
                        compact
                        path={`steps[${index}].videoSeconds`}
                        hint={videoTimeInvalid(step.videoTime) ? 'Use m:ss, e.g. 2:15' : undefined}
                      >
                        <Input
                          value={step.videoTime}
                          inputMode="numeric"
                          placeholder="2:15"
                          aria-invalid={videoTimeInvalid(step.videoTime)}
                          className={cn(videoTimeInvalid(step.videoTime) && 'border-destructive')}
                          onChange={(event) => patchStep(step.uid, { videoTime: event.target.value })}
                        />
                      </Field>
                    </div>

                    {draft.ingredients.some((ingredient) => ingredient.name.trim()) && (
                      <div className="mt-3">
                        <p className="mb-1 text-xs font-medium text-muted-foreground">Uses</p>
                        <div className="flex flex-wrap gap-1.5">
                          {draft.ingredients
                            .filter((ingredient) => ingredient.name.trim())
                            .map((ingredient) => {
                              const active = step.uses.includes(ingredient.uid);
                              return (
                                <button
                                  key={ingredient.uid}
                                  type="button"
                                  onClick={() =>
                                    patchStep(step.uid, {
                                      uses: active
                                        ? step.uses.filter((uid) => uid !== ingredient.uid)
                                        : [...step.uses, ingredient.uid],
                                    })
                                  }
                                >
                                  <Chip active={active}>{ingredient.name}</Chip>
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    <div className="mt-2 flex">
                      <RowActions
                        label="step"
                        onInsert={() => patch({ steps: insertAfter(draft.steps, index, newStep()) })}
                        onRemove={() => patch({ steps: draft.steps.filter((row) => row.uid !== step.uid) })}
                      />
                    </div>
                  </>
                )}
              </SortableRow>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
    </Card>
  );
}
