import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, Copy, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { Card, Chip } from '@/components/ui/primitives';
import type { ImportChoice } from '@/lib/importPlan';
import { toPreviewRecipe } from '@/lib/importPlan';
import { formatMinutes, scaleFactor } from '@/lib/quantity';
import { hasNutrition, nutritionLabel, nutritionParts } from '@/lib/nutrition';
import type { ImportPreviewItem, RecipeUpsert } from '@/lib/types';
import { cn } from '@/lib/utils';
import { StepCard } from '../cook/StepCard';
import { IngredientPanel } from '../recipes/IngredientPanel';
import { RecipeForm } from '../recipes/RecipeForm';

interface Props {
  item: ImportPreviewItem;
  choice: ImportChoice;
  onChoice: (choice: ImportChoice) => void;
  /** Turning the checkbox on uses this; a likely duplicate is replaced rather than copied. */
  enabledChoice: ImportChoice;
  expanded: boolean;
  onToggleExpanded: () => void;
  /** Undefined while not editing; otherwise the field path to jump to (null for the top). */
  editFocus: string | null | undefined;
  onEdit: (focus: string | null) => void;
  onApply: (recipe: RecipeUpsert) => void;
  onCancelEdit: () => void;
}

function choiceValue(choice: ImportChoice): string {
  return choice.kind === 'replace' ? `replace:${choice.targetId}` : choice.kind;
}

function parseChoice(value: string): ImportChoice {
  if (value.startsWith('replace:')) return { kind: 'replace', targetId: Number(value.slice('replace:'.length)) };
  return value === 'skip' ? { kind: 'skip' } : { kind: 'create' };
}

export function PreviewItem({
  item,
  choice,
  onChoice,
  enabledChoice,
  expanded,
  onToggleExpanded,
  editFocus,
  onEdit,
  onApply,
  onCancelEdit,
}: Props) {
  const { recipe, warnings, duplicates } = item;
  const selected = choice.kind !== 'skip';

  if (editFocus !== undefined) {
    return (
      <Card className="p-4">
        <RecipeForm
          initial={recipe}
          focus={editFocus}
          submitLabel="Apply changes"
          onSubmit={onApply}
          onCancel={onCancelEdit}
        />
      </Card>
    );
  }

  const meta = [
    `${recipe.ingredients?.length ?? 0} ingredients`,
    `${recipe.steps?.length ?? 0} steps`,
    recipe.times?.totalMinutes ? formatMinutes(recipe.times.totalMinutes) : null,
    recipe.category ?? null,
    recipe.nutrition?.kcal != null ? `${Math.round(recipe.nutrition.kcal)} kcal` : null,
  ].filter(Boolean);

  return (
    <Card className={cn('p-4 transition-opacity', !selected && 'opacity-60')}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <input
          type="checkbox"
          checked={selected}
          aria-label={`Import ${recipe.title}`}
          onChange={(event) => onChoice(event.target.checked ? enabledChoice : { kind: 'skip' })}
          className="size-4 accent-[var(--kl-primary)]"
        />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{recipe.title}</h3>
          <p className="text-xs text-muted-foreground">{meta.join(' · ')}</p>
        </div>
        {warnings.length > 0 && (
          <Chip>
            <AlertTriangle />
            {warnings.length}
          </Chip>
        )}
        <Button variant="ghost" size="sm" onClick={onToggleExpanded} aria-expanded={expanded}>
          {expanded ? <ChevronDown /> : <ChevronRight />}
          {expanded ? 'Collapse' : 'Expand'}
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onEdit(null)}>
          <Pencil />
          Edit
        </Button>
      </div>

      {duplicates.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] bg-muted/60 px-3 py-2 text-xs">
          <Copy className="size-3.5 shrink-0" />
          <span className="min-w-0 flex-1">
            Might already exist:{' '}
            {duplicates.map((duplicate, index) => (
              <span key={duplicate.recipeId}>
                {index > 0 && ', '}
                <span className="font-semibold">{duplicate.title}</span> (
                {duplicate.matchedBy === 'SOURCE' ? 'same source' : 'same title'})
              </span>
            ))}
          </span>
          <Select
            aria-label={`What to do with ${recipe.title}`}
            className="h-8 w-auto text-xs"
            value={choiceValue(choice)}
            onChange={(event) => onChoice(parseChoice(event.target.value))}
          >
            <option value="skip">Skip</option>
            {duplicates.map((duplicate) => (
              <option key={duplicate.recipeId} value={`replace:${duplicate.recipeId}`}>
                Replace “{duplicate.title}”
              </option>
            ))}
            <option value="create">Save as new</option>
          </Select>
        </div>
      )}

      {warnings.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-border pt-3">
          {warnings.map((warning, index) => (
            <li key={index} className="flex items-start gap-2 text-xs text-muted-foreground">
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
              {warning.path ? (
                <button
                  type="button"
                  className="text-left underline decoration-dotted underline-offset-2 hover:text-foreground"
                  onClick={() => onEdit(warning.path)}
                >
                  {warning.message}
                </button>
              ) : (
                warning.message
              )}
            </li>
          ))}
        </ul>
      )}

      {expanded && <ReadOnlyRecipe recipe={recipe} />}
    </Card>
  );
}

/** The recipe as the detail page will show it, without anything that needs a saved id. */
function ReadOnlyRecipe({ recipe }: { recipe: RecipeUpsert }) {
  const { ingredients, steps } = useMemo(() => toPreviewRecipe(recipe), [recipe]);
  const ingredientsById = useMemo(() => new Map(ingredients.map((row) => [row.id, row])), [ingredients]);
  const baseServings = recipe.servings?.amount ?? null;
  const [servings, setServings] = useState(baseServings ?? 1);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const factor = scaleFactor(baseServings, servings);

  return (
    <div className="mt-4 space-y-4 border-t border-border pt-4">
      {recipe.description && <p className="text-sm text-muted-foreground">{recipe.description}</p>}
      <IngredientPanel
        ingredients={ingredients}
        servings={servings}
        baseServings={baseServings}
        servingUnit={recipe.servings?.unit}
        factor={factor}
        onServingsChange={setServings}
        checked={checked}
        onToggle={(id) =>
          setChecked((previous) => {
            const next = new Set(previous);
            if (next.has(id)) next.delete(id);
            else next.add(id);
            return next;
          })
        }
        compact
      />
      {hasNutrition(recipe.nutrition) && (
        <p className="text-sm">
          <span className="mr-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Nutrition · {nutritionLabel(recipe.nutrition.source, baseServings != null && baseServings > 0)}
          </span>
          {nutritionParts(recipe.nutrition).join(' · ')}
        </p>
      )}
      <ol className="space-y-4">
        {steps.map((step, index) => (
          <li key={step.id}>
            <StepCard step={step} index={index} ingredientsById={ingredientsById} factor={factor} mode="read" />
          </li>
        ))}
      </ol>
      {recipe.tips && (
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Tips</p>
          <p className="mt-1 whitespace-pre-line text-sm">{recipe.tips}</p>
        </div>
      )}
    </div>
  );
}
