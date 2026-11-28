import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  CalendarPlus,
  ChefHat,
  Clock,
  ExternalLink,
  FileDown,
  Gauge,
  ImagePlus,
  Pencil,
  ShoppingCart,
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
import { isYouTubeUrl, youTubeVideoId } from '@/lib/youtube';
import { formatMinutes, scaleFactor } from '@/lib/quantity';
import {
  currentIndex,
  hasStepProgress,
  resetServings,
  scaleToIngredient,
  setServings as setCookServings,
  toggleIngredient as toggleCookIngredient,
} from '@/lib/cookSession';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { cn } from '@/lib/utils';
import { StepCard } from '@/features/cook/StepCard';
import { clearCookSession, useCookSession } from '@/features/cook/useCookSession';
import { openRecipeHtml } from './exportHtml';
import { IngredientPanel } from './IngredientPanel';
import { NutritionCard } from './NutritionCard';
import {
  useDeleteRecipe,
  useRecipe,
  useRecipeImageFromSource,
  useRemoveRecipeImage,
  useToggleFavorite,
  useToggleWantToCook,
  useUploadRecipeImage,
} from './queries';
import { CookLogSection } from '@/features/cooklog/CookLogSection';
import { useCookLogs } from '@/features/cooklog/queries';
import { AddToListDialog } from '@/features/shopping/AddToListDialog';
import { AddToPlanDialog } from '@/features/plan/AddToPlanDialog';
import { cookedTimes, formatCookedOn, stars } from '@/lib/cookLog';
import { useNotesAutoSave } from './useNotesAutoSave';
import { VideoEmbed, type VideoEmbedHandle } from './VideoEmbed';

export function RecipeDetail({ id }: { id: number }) {
  const navigate = useNavigate();
  const { data: recipe, isLoading } = useRecipe(id);
  const toggleFavorite = useToggleFavorite();
  const toggleWantToCook = useToggleWantToCook();
  // Shares the query (and cache) with the Cooking log section below.
  const { data: cookLogs } = useCookLogs(id);
  const lastRating = cookLogs?.[0]?.rating ?? null;
  const deleteRecipe = useDeleteRecipe();
  const uploadImage = useUploadRecipeImage();
  const removeImage = useRemoveRecipeImage();
  const imageFromSource = useRecipeImageFromSource();

  const { notes, setNotes, status: notesStatus, retry: retryNotes } = useNotesAutoSave(id, recipe);
  const video = useRef<VideoEmbedHandle>(null);
  const [addingToList, setAddingToList] = useState(false);
  const [planning, setPlanning] = useState(false);
  useDocumentTitle(recipe?.id === id ? recipe.title : null);

  // Ticked ingredients and the chosen servings live in the cook session shared with Cook Mode (U5.1).
  const { session: cookSession, update: updateCook, clear: clearCook } = useCookSession(recipe);
  const servings = cookSession?.servings ?? (recipe?.baseServings ? Math.round(recipe.baseServings) : 1);
  const checked = useMemo(() => new Set(cookSession?.checkedIngredientIds ?? []), [cookSession]);
  const cookProgress = hasStepProgress(cookSession) && recipe ? currentIndex(cookSession!, recipe) + 1 : null;
  const videoId = youTubeVideoId(recipe?.sourceUrl);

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
                variant={recipe.wantToCook ? 'primary' : 'outline'}
                size="icon"
                aria-label={recipe.wantToCook ? 'Remove from Want to cook' : 'Add to Want to cook'}
                title="Want to cook"
                onClick={() => toggleWantToCook.mutate({ id: recipe.id, wantToCook: !recipe.wantToCook })}
              >
                <Bookmark className={cn(recipe.wantToCook && 'fill-current')} />
              </Button>
              <Button
                variant="outline"
                size="icon"
                aria-label="Add to plan"
                title="Plan"
                onClick={() => setPlanning(true)}
              >
                <CalendarPlus />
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
        {recipe.cookCount > 0 && (
          <p className="mt-2 text-sm text-muted-foreground">
            {cookedTimes(recipe.cookCount)}
            {recipe.lastCookedOn && ` · last ${formatCookedOn(recipe.lastCookedOn)}`}
            {lastRating ? (
              <span className="ml-1.5 text-primary" aria-label={`last rated ${lastRating} of 5 stars`}>
                {stars(lastRating)}
              </span>
            ) : null}
          </p>
        )}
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
        {videoId && (
          <div className="mt-6">
            <VideoEmbed ref={video} videoId={videoId} poster={recipe.imageKey ? imageSrc(recipe.imageKey) : null} />
          </div>
        )}
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,320px)_1fr]">
          <div>
            <IngredientPanel
              ingredients={recipe.ingredients}
              servings={servings}
              baseServings={recipe.baseServings}
              servingUnit={recipe.servingUnit}
              factor={factor}
              onServingsChange={(value) => updateCook((s, at) => setCookServings(s, value, at))}
              scaledBy={cookSession?.scaledBy}
              onScaleTo={(value, scaledBy) => updateCook((s, at) => scaleToIngredient(s, value, scaledBy, at))}
              onResetServings={() => updateCook((s, at) => resetServings(s, at))}
              checked={checked}
              onToggle={(ingredientId) => updateCook((s, at) => toggleCookIngredient(s, ingredientId, at))}
              actions={
                recipe.ingredients.length > 0 ? (
                  <Button variant="ghost" size="sm" onClick={() => setAddingToList(true)} title="Add to shopping list">
                    <ShoppingCart />
                    Add to list
                  </Button>
                ) : null
              }
            />
            <NutritionCard key={recipe.id} recipe={recipe} />
          </div>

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
                  <StepCard
                    step={step}
                    index={index}
                    ingredientsById={ingredientsById}
                    factor={factor}
                    mode="read"
                    onVideo={videoId ? (seconds) => video.current?.seekTo(seconds) : undefined}
                  />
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
        <CookLogSection recipeId={recipe.id} servings={recipe.baseServings ? servings : null} />
        {addingToList && (
          <AddToListDialog recipe={recipe} servings={servings} factor={factor} onClose={() => setAddingToList(false)} />
        )}
        {planning && <AddToPlanDialog recipe={recipe} servings={servings} onClose={() => setPlanning(false)} />}
        <section className="mt-10">
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">My notes</h2>
          <p className="mb-2 text-xs text-muted-foreground">
            What holds every time you cook it. For how one particular time went, log a cook above.
          </p>
          <Textarea
            rows={3}
            placeholder="What you changed, what to do differently next time…"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
          <p className="mt-1 h-4 text-xs text-muted-foreground" aria-live="polite">
            {notesStatus === 'saving' && 'Saving…'}
            {notesStatus === 'saved' && 'Saved'}
            {notesStatus === 'error' && (
              <button type="button" className="text-destructive underline" onClick={retryNotes}>
                Couldn't save · click to retry
              </button>
            )}
          </p>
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
