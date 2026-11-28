import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChefHat,
  Clock,
  ExternalLink,
  FileDown,
  Gauge,
  ImagePlus,
  Pencil,
  Star,
  Trash2,
  Users,
  Youtube,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { Chip, Skeleton } from '@/components/ui/primitives';
import { confirmAction } from '@/lib/confirm';
import { ImageDropZone } from '@/components/ImageDropZone';
import { toast } from 'sonner';
import { imageSrc } from '@/lib/api';
import { isYouTubeUrl } from '@/lib/youtube';
import { formatMinutes, scaleFactor } from '@/lib/quantity';
import {
  currentIndex,
  hasStepProgress,
  setServings as setCookServings,
  toggleIngredient as toggleCookIngredient,
} from '@/lib/cookSession';
import { cn } from '@/lib/utils';
import { StepCard } from '@/features/cook/StepCard';
import { clearCookSession, useCookSession } from '@/features/cook/useCookSession';
import { openRecipeHtml } from './exportHtml';
import { IngredientPanel } from './IngredientPanel';
import {
  useDeleteRecipe,
  useRecipe,
  useRecipeImageFromSource,
  useRemoveRecipeImage,
  useSaveNotes,
  useToggleFavorite,
  useUploadRecipeImage,
} from './queries';

export function RecipeDetail({ id }: { id: number }) {
  const navigate = useNavigate();
  const { data: recipe, isLoading } = useRecipe(id);
  const toggleFavorite = useToggleFavorite();
  const saveNotes = useSaveNotes();
  const deleteRecipe = useDeleteRecipe();
  const uploadImage = useUploadRecipeImage();
  const removeImage = useRemoveRecipeImage();
  const imageFromSource = useRecipeImageFromSource();

  const [notes, setNotes] = useState('');
  const initializedFor = useRef<number | null>(null);
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  // Ticked ingredients and the chosen servings live in the cook session shared with Cook Mode (U5.1).
  const { session: cookSession, update: updateCook, clear: clearCook } = useCookSession(recipe);
  const servings = cookSession?.servings ?? (recipe?.baseServings ? Math.round(recipe.baseServings) : 1);
  const checked = useMemo(() => new Set(cookSession?.checkedIngredientIds ?? []), [cookSession]);
  const cookProgress = hasStepProgress(cookSession) && recipe ? currentIndex(cookSession!, recipe) + 1 : null;

  // Seed the notes once per recipe. Re-running on every refetch (e.g. after toggling favourite)
  // would throw away notes still being typed.
  useEffect(() => {
    if (!recipe || initializedFor.current === recipe.id) return;
    initializedFor.current = recipe.id;
    setNotes(recipe.personalNotes ?? '');
  }, [recipe]);

  // Cook Mode's "Write a note" lands here with ?focus=notes.
  useEffect(() => {
    if (!recipe || searchParams.get('focus') !== 'notes') return;
    notesRef.current?.focus();
    notesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const next = new URLSearchParams(searchParams);
    next.delete('focus');
    setSearchParams(next, { replace: true });
  }, [recipe, searchParams, setSearchParams]);

  const factor = useMemo(() => scaleFactor(recipe?.baseServings ?? null, servings), [recipe?.baseServings, servings]);
  const ingredientsById = useMemo(
    () => new Map((recipe?.ingredients ?? []).map((ingredient) => [ingredient.id, ingredient])),
    [recipe],
  );

  if (isLoading || !recipe) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-56 w-full rounded-[var(--radius-card)]" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
      </div>
    );
  }

  const hero = imageSrc(recipe.imageKey, recipe.imageUrl);

  return (
    <article className="h-full overflow-y-auto scrollbar-thin">
      <ImageDropZone
        className="relative"
        disabled={uploadImage.isPending}
        onFile={(file) =>
          uploadImage.mutate(
            { id: recipe.id, file },
            { onError: (error) => toast.error(error instanceof Error ? error.message : 'Could not upload the photo.') },
          )
        }
      >
        {({ openPicker, isDragging }) => (
          <>
            <Button
              variant="outline"
              size="icon"
              aria-label="Back to list"
              className="absolute left-3 top-3 z-10 md:hidden"
              onClick={() => navigate('/recipes')}
            >
              <ArrowLeft />
            </Button>

            {hero ? (
              <img src={hero} alt="" className="h-56 w-full object-cover sm:h-72" loading="lazy" />
            ) : (
              <div className="grid h-40 w-full place-items-center bg-muted text-muted-foreground">
                <ChefHat className="size-8" />
              </div>
            )}

            {isDragging && (
              <div className="pointer-events-none absolute inset-0 grid place-items-center bg-background/70 text-sm font-medium">
                Drop a photo to use it as the cover
              </div>
            )}

            <div className="absolute right-3 top-3 flex gap-2">
              <Button
                variant={recipe.favorite ? 'primary' : 'outline'}
                size="icon"
                aria-label={recipe.favorite ? 'Remove from favourites' : 'Add to favourites'}
                onClick={() => toggleFavorite.mutate({ id: recipe.id, favorite: !recipe.favorite })}
              >
                <Star className={cn(recipe.favorite && 'fill-current')} />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Export recipe"
                onClick={() => void openRecipeHtml(recipe)}
              >
                <FileDown />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Edit recipe"
                onClick={() => navigate(`/recipes/${recipe.id}/edit`)}
              >
                <Pencil />
              </Button>
            </div>

            <div className="absolute bottom-3 right-3 flex gap-2">
              <Button variant="outline" size="sm" onClick={openPicker} disabled={uploadImage.isPending}>
                <ImagePlus />
                {uploadImage.isPending ? 'Uploading…' : recipe.imageKey ? 'Replace photo' : 'Add photo'}
              </Button>
              {isYouTubeUrl(recipe.sourceUrl) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    imageFromSource.mutate(recipe.id, {
                      onError: (error) =>
                        toast.error(error instanceof Error ? error.message : 'Could not fetch the video cover.'),
                    })
                  }
                  disabled={imageFromSource.isPending}
                >
                  <Youtube />
                  {imageFromSource.isPending ? 'Fetching…' : 'Use video cover'}
                </Button>
              )}
              {recipe.imageKey && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => removeImage.mutate(recipe.id)}
                  disabled={removeImage.isPending}
                >
                  Remove
                </Button>
              )}
            </div>
          </>
        )}
      </ImageDropZone>

      <div className="mx-auto max-w-3xl px-5 py-6">
        {recipe.category && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            <Chip className="uppercase">{recipe.category.name}</Chip>
          </div>
        )}
        <h1 className="text-3xl font-bold leading-tight">{recipe.title}</h1>
        {recipe.description && <p className="mt-2 text-muted-foreground">{recipe.description}</p>}
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {recipe.totalMinutes ? (
            <Chip>
              <Clock />
              {formatMinutes(recipe.totalMinutes)}
            </Chip>
          ) : null}
          {recipe.baseServings ? (
            <Chip>
              <Users />
              Serves {recipe.baseServings}
            </Chip>
          ) : null}
          {recipe.difficulty ? (
            <Chip className="capitalize">
              <Gauge />
              {recipe.difficulty.toLowerCase()}
            </Chip>
          ) : null}
          {recipe.sourceUrl ? (
            <a href={recipe.sourceUrl} target="_blank" rel="noreferrer noopener">
              <Chip className="hover:bg-border">
                <ExternalLink />
                {recipe.sourceName ?? 'Source'}
              </Chip>
            </a>
          ) : recipe.sourceName ? (
            <Chip>{recipe.sourceName}</Chip>
          ) : null}

          {recipe.steps.length > 0 && (
            <div className="ml-auto flex items-center gap-1">
              {cookProgress !== null && (
                <Button variant="ghost" size="sm" onClick={clearCook} title="Clear cooking progress">
                  Start over
                </Button>
              )}
              <Button variant="primary" size="sm" onClick={() => navigate(`/recipes/${recipe.id}/cook`)}>
                <ChefHat />
                {cookProgress !== null ? `Continue · step ${cookProgress}/${recipe.steps.length}` : 'Cook Mode'}
              </Button>
            </div>
          )}
        </div>
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,320px)_1fr]">
          <IngredientPanel
            ingredients={recipe.ingredients}
            servings={servings}
            baseServings={recipe.baseServings}
            servingUnit={recipe.servingUnit}
            factor={factor}
            onServingsChange={(value) => updateCook((s, at) => setCookServings(s, value, at))}
            checked={checked}
            onToggle={(ingredientId) => updateCook((s, at) => toggleCookIngredient(s, ingredientId, at))}
          />

          <section>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Method</h2>
            <ol className="space-y-4">
              {recipe.steps.map((step, index) => (
                <li key={step.id}>
                  {step.section && step.section !== recipe.steps[index - 1]?.section && (
                    <p className="mb-2 mt-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {step.section}
                    </p>
                  )}
                  <StepCard step={step} index={index} ingredientsById={ingredientsById} factor={factor} mode="read" />
                </li>
              ))}
            </ol>
          </section>
        </div>
        {recipe.tips && (
          <section className="mt-10">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tips</h2>
            <p className="whitespace-pre-wrap rounded-[var(--radius-card)] bg-surface-raised p-4 text-sm leading-relaxed">
              {recipe.tips}
            </p>
          </section>
        )}
        <section className="mt-10">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">My notes</h2>
          <Textarea
            ref={notesRef}
            rows={3}
            placeholder="What you changed, what to do differently next time…"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            onBlur={() =>
              notes !== (recipe.personalNotes ?? '') &&
              saveNotes.mutate(
                { id: recipe.id, notes },
                { onError: () => toast.error('Could not save your notes. Please try again.') },
              )
            }
          />
        </section>
        <div className="mt-10 border-t border-border pt-4">
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:bg-destructive/10"
            onClick={async () => {
              const ok = await confirmAction({
                title: `Delete "${recipe.title}"?`,
                description: 'This cannot be undone.',
                confirmLabel: 'Delete',
                destructive: true,
              });
              if (!ok) return;
              deleteRecipe.mutate(recipe.id, {
                onSuccess: () => {
                  clearCookSession(recipe.id);
                  toast.success(`Deleted "${recipe.title}"`);
                  navigate('/recipes');
                },
                onError: () => toast.error('Could not delete the recipe.'),
              });
            }}
          >
            <Trash2 />
            Delete recipe
          </Button>
        </div>
      </div>
    </article>
  );
}
