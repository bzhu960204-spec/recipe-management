import { useMemo, useState, type ReactNode } from 'react';
import { Check, Copy, Minus, Plus, X } from 'lucide-react';
import * as Checkbox from '@radix-ui/react-checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Chip } from '@/components/ui/primitives';
import type { ScaledBy } from '@/lib/cookSession';
import { formatAmount, formatServings, servingsForAmount } from '@/lib/quantity';
import { formatDecimal, isConvertible, metricBase, roundMetric, type UnitSystem } from '@/lib/units';
import { cn } from '@/lib/utils';
import type { Ingredient } from '@/lib/types';
import { useUnitStore } from '@/stores/units';

interface Props {
  ingredients: Ingredient[];
  servings: number;
  baseServings: number | null;
  servingUnit?: string | null;
  factor: number;
  onServingsChange: (value: number) => void;
  /** "I have 300 g of …" (U4.3); omit onScaleTo to hide the feature. */
  scaledBy?: ScaledBy | null;
  onScaleTo?: (servings: number, scaledBy: ScaledBy) => void;
  onResetServings?: () => void;
  checked: Set<number>;
  onToggle: (id: number) => void;
  compact?: boolean;
  /** Extra header buttons next to Copy (the detail page's "Add to list"). */
  actions?: ReactNode;
}

const MULTIPLIERS = [
  { label: '×½', value: 0.5 },
  { label: '×1', value: 1 },
  { label: '×2', value: 2 },
];

/**
 * The unit the "I have" box asks in: grams/millilitres when metric display converts this ingredient,
 * otherwise the ingredient's own unit. `per` is how many of those make one of the original unit.
 */
function inputUnit(ingredient: Ingredient, system: UnitSystem): { unit: string | null; per: number } {
  const base = metricBase(ingredient.canonicalUnit);
  if (system === 'metric' && base?.approximate) return { unit: base.unit, per: base.per };
  return { unit: ingredient.unit, per: 1 };
}

/**
 * Shopping context: amounts first, grouped by section, tickable.
 * Optional items are separated out so a shopping trip is not padded with maybes.
 */
export function IngredientPanel({
  ingredients,
  servings,
  baseServings,
  servingUnit,
  factor,
  onServingsChange,
  scaledBy,
  onScaleTo,
  onResetServings,
  checked,
  onToggle,
  compact = false,
  actions,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [anchorFor, setAnchorFor] = useState<number | null>(null);
  const system = useUnitStore((state) => state.system);
  const setSystem = useUnitStore((state) => state.setSystem);

  const sections = useMemo(() => {
    const grouped = new Map<string, Ingredient[]>();
    ingredients.forEach((ingredient) => {
      const key = ingredient.section ?? '';
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(ingredient);
    });
    return [...grouped.entries()];
  }, [ingredients]);

  const hasConvertible = useMemo(
    () => ingredients.some((ingredient) => isConvertible(ingredient.canonicalUnit)),
    [ingredients],
  );
  const canScale = Boolean(onScaleTo) && baseServings !== null && baseServings > 0;
  const anchor = scaledBy ? ingredients.find((ingredient) => ingredient.id === scaledBy.ingredientId) : undefined;

  async function copyAll() {
    const lines = ingredients.map((ingredient) => {
      const amount = formatAmount(ingredient, factor, system);
      return [amount, ingredient.name, ingredient.note ? `(${ingredient.note})` : ''].filter(Boolean).join(' ').trim();
    });
    await navigator.clipboard.writeText(lines.join('\n'));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  function applyHave(ingredient: Ingredient, have: number) {
    if (!onScaleTo || !baseServings || !ingredient.quantityMin) return;
    const { unit, per } = inputUnit(ingredient, system);
    onScaleTo(servingsForAmount(baseServings, ingredient.quantityMin * per, have), {
      ingredientId: ingredient.id,
      amount: have,
      unit,
    });
    setAnchorFor(null);
  }

  return (
    <section className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2
          className={cn(
            'font-semibold',
            compact ? 'text-sm' : 'text-xs uppercase tracking-wider text-muted-foreground',
          )}
        >
          Ingredients
        </h2>
        <div className="flex items-center gap-1">
          {hasConvertible && (
            <div
              role="group"
              aria-label="Units"
              className="flex rounded-[var(--radius-control)] border border-border p-0.5 text-xs"
            >
              {(['original', 'metric'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={system === option}
                  onClick={() => setSystem(option)}
                  className={cn(
                    'rounded-[calc(var(--radius-control)-2px)] px-2 py-0.5 font-medium capitalize transition-colors',
                    system === option ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {!compact && (
            <Button variant="ghost" size="sm" onClick={copyAll} title="Copy the scaled list">
              {copied ? <Check /> : <Copy />}
              {copied ? 'Copied' : 'Copy'}
            </Button>
          )}
          {actions}
        </div>
      </header>

      {baseServings !== null && baseServings > 0 && (
        <div className="space-y-2 rounded-[var(--radius-card)] border border-border bg-surface-raised p-1.5">
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fewer servings"
              disabled={servings - 1 < 1}
              onClick={() => onServingsChange(servings - 1)}
            >
              <Minus />
            </Button>
            <span className="flex-1 text-center text-sm font-medium">
              Serves {formatServings(servings)}
              {servingUnit && servingUnit !== 'servings' ? ` ${servingUnit}` : ''}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="More servings"
              disabled={servings + 1 > 99}
              onClick={() => onServingsChange(servings + 1)}
            >
              <Plus />
            </Button>
          </div>

          {/* Stepping one serving at a time off a large base gives amounts no kitchen can measure. */}
          <div className="flex gap-1 px-1 pb-0.5">
            {MULTIPLIERS.map((multiplier) => {
              const target = Math.min(99, Math.max(1, Math.round(baseServings * multiplier.value)));
              return (
                <Button
                  key={multiplier.label}
                  variant={servings === target ? 'primary' : 'outline'}
                  size="sm"
                  className="flex-1"
                  aria-label={`Scale to ${multiplier.label} of ${baseServings}`}
                  onClick={() => onServingsChange(target)}
                >
                  {multiplier.label}
                </Button>
              );
            })}
          </div>

          {scaledBy && anchor && (
            <div className="flex items-center gap-2 rounded-[var(--radius-control)] bg-accent px-2 py-1 text-xs text-accent-foreground">
              <span className="min-w-0 flex-1">
                Scaled to{' '}
                <span className="font-semibold tabular-nums" translate="no">
                  {formatDecimal(scaledBy.amount)}
                  {scaledBy.unit ? ` ${scaledBy.unit}` : ''}
                </span>{' '}
                {anchor.name} · ×{formatDecimal(factor)}
              </span>
              {onResetServings && (
                <button type="button" className="font-medium underline" onClick={onResetServings}>
                  Reset
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <ul className="divide-y divide-border">
        {sections.map(([section, items]) => (
          <li key={section || 'default'} className="py-1">
            {section && (
              <p className="px-1 pb-1 pt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {section}
              </p>
            )}
            <ul>
              {items.map((ingredient) => (
                <IngredientRow
                  key={ingredient.id}
                  ingredient={ingredient}
                  factor={factor}
                  system={system}
                  checked={checked.has(ingredient.id)}
                  onToggle={() => onToggle(ingredient.id)}
                  anchorOpen={anchorFor === ingredient.id}
                  onAnchor={
                    canScale && ingredient.scalable && (ingredient.quantityMin ?? 0) > 0
                      ? () => setAnchorFor((open) => (open === ingredient.id ? null : ingredient.id))
                      : undefined
                  }
                  onHave={(have) => applyHave(ingredient, have)}
                  onCloseAnchor={() => setAnchorFor(null)}
                />
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

function IngredientRow({
  ingredient,
  factor,
  system,
  checked,
  onToggle,
  anchorOpen,
  onAnchor,
  onHave,
  onCloseAnchor,
}: {
  ingredient: Ingredient;
  factor: number;
  system: UnitSystem;
  checked: boolean;
  onToggle: () => void;
  anchorOpen: boolean;
  onAnchor?: () => void;
  onHave: (have: number) => void;
  onCloseAnchor: () => void;
}) {
  const amount = formatAmount(ingredient, factor, system);

  return (
    <li>
      <label
        className={cn(
          'flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] px-1 py-2 transition-colors hover:bg-muted',
          checked && 'opacity-45',
        )}
      >
        <Checkbox.Root
          checked={checked}
          onCheckedChange={onToggle}
          className="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[4px] border border-border bg-input data-[state=checked]:border-primary data-[state=checked]:bg-primary"
        >
          <Checkbox.Indicator>
            <Check className="size-3.5 text-primary-foreground" />
          </Checkbox.Indicator>
        </Checkbox.Root>

        <span className={cn('min-w-0 flex-1 text-sm leading-snug', checked && 'line-through')}>
          {amount &&
            (onAnchor ? (
              <button
                type="button"
                title="Scale the recipe to how much you have"
                aria-label={`Scale by how much ${ingredient.name} you have (${amount})`}
                aria-expanded={anchorOpen}
                onClick={(event) => {
                  // Inside the row's <label>: do not let the click tick the ingredient.
                  event.preventDefault();
                  event.stopPropagation();
                  onAnchor();
                }}
                className="font-semibold tabular-nums underline decoration-dotted underline-offset-4 hover:decoration-solid"
              >
                {amount}
              </button>
            ) : (
              <span className="font-semibold tabular-nums">{amount}</span>
            ))}{' '}
          <span>{ingredient.name}</span>
          {ingredient.note && <span className="text-muted-foreground">, {ingredient.note}</span>}
          {ingredient.optional && <Chip className="ml-2 align-middle text-[10px]">optional</Chip>}
          {!ingredient.scalable && ingredient.quantityMin !== null && (
            <Chip className="ml-2 align-middle text-[10px]">not scaled</Chip>
          )}
        </span>
      </label>
      {anchorOpen && (
        <HaveForm ingredient={ingredient} factor={factor} system={system} onApply={onHave} onClose={onCloseAnchor} />
      )}
    </li>
  );
}

/** Small inline form under the row: "I have [300] g 冷冻鱼柳". */
function HaveForm({
  ingredient,
  factor,
  system,
  onApply,
  onClose,
}: {
  ingredient: Ingredient;
  factor: number;
  system: UnitSystem;
  onApply: (have: number) => void;
  onClose: () => void;
}) {
  const { unit, per } = inputUnit(ingredient, system);
  const current = (ingredient.quantityMin ?? 0) * factor * per;
  const [value, setValue] = useState(() => formatDecimal(per === 1 ? current : roundMetric(current)));
  const have = Number(value);
  const valid = value.trim() !== '' && Number.isFinite(have) && have > 0;

  return (
    <form
      className="mb-2 ml-8 flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface-raised p-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onApply(have);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <span className="text-muted-foreground">I have</span>
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        autoFocus
        aria-label={`Amount of ${ingredient.name} you have`}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="h-8 w-24"
      />
      <span className="min-w-0 flex-1 truncate">
        {unit ? `${unit} ` : ''}
        {ingredient.name}
      </span>
      <Button type="submit" size="sm" variant="primary" disabled={!valid}>
        Scale
      </Button>
      <Button type="button" size="icon" variant="ghost" aria-label="Cancel" onClick={onClose}>
        <X />
      </Button>
    </form>
  );
}
