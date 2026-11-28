import { useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useLlmStatus } from '@/features/import/queries';
import { hasNutrition, nutritionLabel, nutritionParts } from '@/lib/nutrition';
import type { NutritionEstimate, RecipeDetail } from '@/lib/types';
import { useEstimateNutrition, useSaveNutrition } from './queries';

/**
 * Nutrition under the ingredients. It never scales with the servings stepper: it is always one serving.
 * Without numbers it offers an estimate from the built-in LLM (when one is set up), shown for approval first.
 */
export function NutritionCard({ recipe }: { recipe: RecipeDetail }) {
  const llm = useLlmStatus();
  const estimate = useEstimateNutrition();
  const save = useSaveNutrition();
  const [preview, setPreview] = useState<NutritionEstimate | null>(null);
  const perServing = recipe.baseServings != null && recipe.baseServings > 0;

  if (hasNutrition(recipe.nutrition)) {
    return (
      <Shell label={nutritionLabel(recipe.nutrition.source, perServing)}>
        <p className="text-sm">{nutritionParts(recipe.nutrition).join(' · ')}</p>
      </Shell>
    );
  }

  if (preview) {
    return (
      <Shell label={`${nutritionLabel('ESTIMATED', perServing)} · not saved`}>
        <p className="text-sm">{nutritionParts(preview.nutrition).join(' · ')}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {preview.model} · {(preview.elapsedMs / 1000).toFixed(1)} s. A rough guess from the ingredient list.
        </p>
        <div className="mt-2 flex gap-2">
          <Button
            size="sm"
            variant="primary"
            disabled={save.isPending}
            onClick={() =>
              save.mutate(
                { id: recipe.id, nutrition: preview.nutrition },
                {
                  onSuccess: () => setPreview(null),
                  onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not save.'),
                },
              )
            }
          >
            <Check />
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setPreview(null)} disabled={save.isPending}>
            <X />
            Discard
          </Button>
        </div>
      </Shell>
    );
  }

  if (!llm.data?.enabled || recipe.ingredients.length === 0) return null;

  return (
    <Button
      variant="outline"
      size="sm"
      className="mt-4"
      disabled={estimate.isPending}
      onClick={() =>
        estimate.mutate(recipe.id, {
          onSuccess: setPreview,
          onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not estimate nutrition.'),
        })
      }
    >
      {estimate.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
      {estimate.isPending ? 'Estimating…' : 'Estimate nutrition'}
    </Button>
  );
}

function Shell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 rounded-[var(--radius-card)] bg-surface-raised p-3" aria-label="Nutrition">
      <h2 className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Nutrition <span className="font-normal normal-case tracking-normal">· {label}</span>
      </h2>
      {children}
    </section>
  );
}
