import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  CheckSquare,
  Dices,
  Download,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  Star,
  Plus,
  Upload,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { Chip } from '@/components/ui/primitives';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { addTerms, recentRandomIds, rememberRandomId, splitTerms } from '@/lib/discovery';
import { commitSummary, toCommitItems } from '@/lib/importPlan';
import type { Difficulty, ImportPreview } from '@/lib/types';
import { cn } from '@/lib/utils';
import { usePantryStore } from '@/stores/pantry';
import { ImportConfirmDialog } from './ImportConfirmDialog';
import { RecipeDetail } from './RecipeDetail';
import { RecipeGrid } from './RecipeGrid';
import { RecipeList, CategoryFilterRow } from './RecipeList';
import { exportRecipes } from './recipeExport';
import { CategoryWall } from './CategoryWall';
import {
  fetchAllRecipeSummaries,
  fetchRandomRecipeId,
  useImportCommit,
  useImportPreviewFile,
  useRecipes,
  useCategories,
} from './queries';

// Drag-and-drop (@dnd-kit) is only needed here, so the dialog loads when it is first opened.
const ManageCategoriesDialog = lazy(() =>
  import('./ManageCategoriesDialog').then((m) => ({ default: m.ManageCategoriesDialog })),
);

const DURATION_FILTERS = [
  { label: '≤ 15 min', value: 15 },
  { label: '≤ 30 min', value: 30 },
  { label: '≤ 60 min', value: 60 },
];

const DIFFICULTY_FILTERS: { label: string; value: Difficulty }[] = [
  { label: 'Easy', value: 'EASY' },
  { label: 'Medium', value: 'MEDIUM' },
  { label: 'Hard', value: 'HARD' },
];

const DEFAULT_SORT = 'updatedAt,desc';
const SORT_OPTIONS = [
  { label: 'Recently updated', value: DEFAULT_SORT },
  { label: 'Newest first', value: 'createdAt,desc' },
  { label: 'Title A–Z', value: 'title,asc' },
  { label: 'Quickest first', value: 'totalMinutes,asc' },
  { label: 'Recently cooked', value: 'lastCookedOn,desc' },
  { label: 'Most cooked', value: 'cookCount,desc' },
];

const SEARCH_DEBOUNCE_MS = 250;
const VIEW_KEY = 'kl.listView';
type ListView = 'list' | 'grid';

export function RecipesPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showFilters, setShowFilters] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const selectedId = id ? Number(id) : undefined;
  // The detail pane names the tab after its recipe; the list only owns the title when nothing is open.
  useDocumentTitle(selectedId === undefined ? 'Recipes' : null);
  const categorySlug = searchParams.get('category') ?? undefined;
  const query = searchParams.get('q') ?? '';
  const favorite = searchParams.get('favorite') === 'true';
  const wantToCook = searchParams.get('wantToCook') === 'true';
  const neverCooked = searchParams.get('neverCooked') === 'true';
  const maxMinutes = searchParams.get('maxMinutes') ? Number(searchParams.get('maxMinutes')) : undefined;
  const difficulty = searchParams.get('difficulty') ?? undefined;
  const sort = searchParams.get('sort') ?? DEFAULT_SORT;
  const have = useMemo(() => splitTerms(searchParams.get('have') ?? ''), [searchParams]);
  const pantry = usePantryStore((state) => state.items);
  const newParam = searchParams.get('new');
  const newIds = useMemo(
    () =>
      new Set(
        (newParam ?? '')
          .split(',')
          .map(Number)
          .filter((value) => Number.isInteger(value) && value > 0),
      ),
    [newParam],
  );

  // The box updates instantly; the URL (and so the request) follows once typing pauses.
  const [queryInput, setQueryInput] = useState(query);
  useEffect(() => setQueryInput(query), [query]);
  useEffect(() => {
    if (queryInput === query) return;
    const timer = window.setTimeout(() => setParam('q', queryInput), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text should restart the timer
  }, [queryInput]);

  const filters = {
    q: query.trim(),
    category: categorySlug,
    favorite,
    wantToCook,
    neverCooked,
    maxMinutes,
    difficulty,
    sort,
    have: have.join(','),
    ignore: have.length > 0 ? pantry.join(',') : '',
  };
  const activeFilterCount = [
    favorite,
    wantToCook,
    neverCooked,
    maxMinutes,
    difficulty,
    have.length > 0,
    sort !== DEFAULT_SORT,
  ].filter(Boolean).length;
  const categories = useCategories();
  const recipes = useRecipes(filters);
  const previewFile = useImportPreviewFile();
  const commit = useImportCommit();
  const [view, setView] = useState<ListView>(() => (localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'list'));
  const [managing, setManaging] = useState(false);
  const [haveInput, setHaveInput] = useState('');
  const [picking, setPicking] = useState(false);
  // Wide screens with nothing open: the grid takes the detail column's space too (design decision F2).
  const wideGrid = view === 'grid' && selectedId === undefined;

  function changeView(next: ListView) {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  }

  function addHave(text: string) {
    const next = addTerms(have, text);
    if (next.length !== have.length) setParam('have', next.join(','));
    setHaveInput('');
  }

  function removeHave(term: string) {
    setParam('have', have.filter((existing) => existing !== term).join(','));
  }

  async function surpriseMe() {
    setPicking(true);
    try {
      const recipeId = await fetchRandomRecipeId(filters, recentRandomIds());
      rememberRandomId(recipeId);
      navigate({ pathname: `/recipes/${recipeId}`, search: searchParams.toString() });
    } catch (cause) {
      toast(
        cause instanceof ApiError && cause.status === 404
          ? 'No recipes match the current filters.'
          : 'Could not pick a recipe.',
      );
    } finally {
      setPicking(false);
    }
  }

  const loadMoreRef = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = recipes;
  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) void fetchNextPage();
      },
      { rootMargin: '400px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  function setParam(key: string, value?: string) {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value === undefined || value === '') next.delete(key);
        else next.set(key, value);
        // The "new" badges belong to the list as it was right after an import; any filter change ends that.
        next.delete('new');
        return next;
      },
      { replace: true },
    );
  }

  function selectCategory(slug?: string) {
    setParam('category', slug);
    if (selectedId) navigate(`/recipes?${new URLSearchParams(slug ? { category: slug } : {}).toString()}`);
  }

  function toggleSelect(recipeId: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(recipeId)) next.delete(recipeId);
      else next.add(recipeId);
      return next;
    });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setActionError(null);
  }

  async function selectAll() {
    setActionError(null);
    try {
      const all = await fetchAllRecipeSummaries(filters);
      setSelectedIds(new Set(all.map((recipe) => recipe.id)));
    } catch {
      setActionError('Could not load the full list to select.');
    }
  }

  async function runExport() {
    if (selectedIds.size === 0) return;
    setActionError(null);
    setExporting(true);
    try {
      await exportRecipes([...selectedIds]);
      exitSelectMode();
    } catch (cause) {
      setActionError(cause instanceof ApiError ? cause.message : 'Export failed. Please try again.');
    } finally {
      setExporting(false);
    }
  }

  function handleDrop(file: File) {
    setActionError(null);
    previewFile.mutate(file, {
      onSuccess: setImportPreview,
      onError: (cause) => setActionError(cause instanceof ApiError ? cause.message : 'Could not read that file.'),
    });
  }

  function confirmImport() {
    if (!importPreview) return;
    setActionError(null);
    commit.mutate(toCommitItems(importPreview.items, new Map()), {
      onSuccess: (result) => {
        setImportPreview(null);
        toast.success(commitSummary(result));
        const ids = [...result.created, ...result.replaced].map((recipe) => recipe.id);
        if (ids.length > 0) navigate(`/recipes?new=${ids.join(',')}`);
      },
      onError: (cause) => setActionError(cause instanceof ApiError ? cause.message : 'Import failed.'),
    });
  }

  const pages = recipes.data?.pages ?? [];
  const totalCount = pages[0]?.totalElements ?? 0;
  const recipeRows = pages.flatMap((page) => page.content);

  return (
    <div
      className={cn(
        'grid h-full min-h-0 grid-cols-1 md:grid-cols-[clamp(300px,32vw,340px)_minmax(0,1fr)]',
        wideGrid
          ? 'lg:grid-cols-[clamp(210px,17vw,264px)_minmax(0,1fr)]'
          : 'lg:grid-cols-[clamp(210px,17vw,264px)_clamp(300px,24vw,360px)_minmax(0,1fr)]',
      )}
    >
      <aside className="hidden min-h-0 overflow-y-auto scrollbar-thin border-r border-border lg:block">
        <CategoryWall
          categories={categories.data ?? []}
          isLoading={categories.isLoading}
          activeSlug={categorySlug}
          totalCount={totalCount}
          onSelect={selectCategory}
          onManage={() => setManaging(true)}
        />
      </aside>

      <section
        className={cn(
          '@container relative flex min-h-0 min-w-0 flex-col border-r border-border',
          selectedId ? 'hidden md:flex' : 'flex',
        )}
        onDragOver={(event) => {
          if (Array.from(event.dataTransfer.types).includes('Files')) {
            event.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = Array.from(event.dataTransfer.files).find(
            (candidate) => candidate.type === 'application/json' || candidate.name.toLowerCase().endsWith('.json'),
          );
          if (file) handleDrop(file);
          else setActionError('Drop a .json recipe file to import.');
        }}
      >
        <header className="border-b border-border p-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="pl-9"
                placeholder="Search titles, ingredients, steps"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
              />
            </div>
            <Button
              variant={showFilters || activeFilterCount > 0 ? 'primary' : 'outline'}
              size="icon"
              aria-label={activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'}
              aria-expanded={showFilters}
              onClick={() => setShowFilters((open) => !open)}
            >
              <SlidersHorizontal />
            </Button>
            <Button
              variant={selectMode ? 'primary' : 'outline'}
              size="icon"
              aria-label={selectMode ? 'Cancel selection' : 'Select recipes to export'}
              onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            >
              <CheckSquare />
            </Button>
            <Button variant="outline" size="icon" aria-label="New recipe" onClick={() => navigate('/recipes/new')}>
              <Plus />
            </Button>
          </div>

          {showFilters && (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => setParam('favorite', favorite ? undefined : 'true')}>
                  <Chip active={favorite}>
                    <Star className={cn(favorite && 'fill-current')} />
                    Favourites
                  </Chip>
                </button>
                <button type="button" onClick={() => setParam('wantToCook', wantToCook ? undefined : 'true')}>
                  <Chip active={wantToCook}>
                    <Bookmark className={cn(wantToCook && 'fill-current')} />
                    Want to cook
                  </Chip>
                </button>
                <button type="button" onClick={() => setParam('neverCooked', neverCooked ? undefined : 'true')}>
                  <Chip active={neverCooked}>Never cooked</Chip>
                </button>
                {DURATION_FILTERS.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() =>
                      setParam('maxMinutes', maxMinutes === filter.value ? undefined : String(filter.value))
                    }
                  >
                    <Chip active={maxMinutes === filter.value}>{filter.label}</Chip>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DIFFICULTY_FILTERS.map((filter) => (
                  <button
                    key={filter.value}
                    type="button"
                    onClick={() => setParam('difficulty', difficulty === filter.value ? undefined : filter.value)}
                  >
                    <Chip active={difficulty === filter.value}>{filter.label}</Chip>
                  </button>
                ))}
              </div>
              <div>
                <Input
                  aria-label="Ingredients I have"
                  placeholder="I have… (e.g. eggs, tomato; Enter to add)"
                  value={haveInput}
                  onChange={(event) => setHaveInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && haveInput.trim()) {
                      event.preventDefault();
                      addHave(haveInput);
                    }
                    if (event.key === 'Backspace' && !haveInput && have.length > 0) removeHave(have[have.length - 1]);
                  }}
                  onBlur={() => haveInput.trim() && addHave(haveInput)}
                />
                {have.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {have.map((term) => (
                      <button key={term} type="button" onClick={() => removeHave(term)} aria-label={`Remove ${term}`}>
                        <Chip active>
                          {term}
                          <X />
                        </Chip>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <Select
                aria-label="Sort recipes"
                value={have.length > 0 ? 'match' : sort}
                disabled={have.length > 0}
                onChange={(event) =>
                  setParam('sort', event.target.value === DEFAULT_SORT ? undefined : event.target.value)
                }
              >
                {have.length > 0 && <option value="match">Best match</option>}
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          )}

          {selectMode ? (
            <div className="mt-2 flex flex-col gap-2 @sm:flex-row @sm:items-center">
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{selectedIds.size} selected</span>
                <Button variant="ghost" size="sm" onClick={() => void selectAll()}>
                  Select all
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setSelectedIds(new Set())}
                  disabled={selectedIds.size === 0}
                >
                  Clear
                </Button>
              </div>
              <Button
                variant="primary"
                size="sm"
                className="w-full @sm:ml-auto @sm:w-auto"
                onClick={() => void runExport()}
                disabled={selectedIds.size === 0 || exporting}
              >
                <Download />
                {exporting ? 'Exporting…' : `Export${selectedIds.size ? ` (${selectedIds.size})` : ''}`}
              </Button>
            </div>
          ) : (
            <div className="mt-2 flex items-center gap-1">
              <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                {totalCount} {totalCount === 1 ? 'recipe' : 'recipes'}
                {categorySlug
                  ? ` in ${categories.data?.find((category) => category.slug === categorySlug)?.name ?? categorySlug}`
                  : ''}
              </p>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Surprise me: open a random recipe from this list"
                title="Surprise me"
                onClick={() => void surpriseMe()}
                disabled={picking}
              >
                <Dices />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={view === 'grid' ? 'Show as list' : 'Show as grid'}
                title={view === 'grid' ? 'List view' : 'Grid view'}
                onClick={() => changeView(view === 'grid' ? 'list' : 'grid')}
              >
                {view === 'grid' ? <List /> : <LayoutGrid />}
              </Button>
            </div>
          )}

          {actionError && !importPreview && <p className="mt-2 text-xs text-destructive">{actionError}</p>}
        </header>

        <CategoryFilterRow
          categories={categories.data ?? []}
          activeSlug={categorySlug}
          onSelect={selectCategory}
          onManage={() => setManaging(true)}
        />

        <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
          {view === 'grid' ? (
            <RecipeGrid
              recipes={recipeRows}
              isLoading={recipes.isLoading}
              selectedId={selectedId}
              selectable={selectMode}
              checkedIds={selectedIds}
              newIds={newIds}
              onToggle={toggleSelect}
            />
          ) : (
            <RecipeList
              recipes={recipeRows}
              isLoading={recipes.isLoading}
              selectedId={selectedId}
              selectable={selectMode}
              checkedIds={selectedIds}
              newIds={newIds}
              onToggle={toggleSelect}
            />
          )}
          {hasNextPage && (
            <div ref={loadMoreRef} className="flex justify-center px-3 pb-4">
              <Button variant="ghost" size="sm" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
                {isFetchingNextPage ? 'Loading…' : 'Load more'}
              </Button>
            </div>
          )}
        </div>

        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-background/80 p-4">
            <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] border border-dashed border-ring px-6 py-8 text-sm font-medium">
              <Upload className="size-6" />
              Drop a recipe file to import
            </div>
          </div>
        )}
      </section>

      <section className={cn('min-h-0', selectedId ? 'block' : 'hidden md:block', wideGrid && 'lg:hidden')}>
        {selectedId ? (
          <RecipeDetail id={selectedId} />
        ) : (
          <div className="grid h-full place-items-center px-8 text-center">
            <p className="max-w-xs text-sm text-muted-foreground">Pick a recipe to see its ingredients and method.</p>
          </div>
        )}
      </section>

      {managing && (
        <Suspense fallback={null}>
          <ManageCategoriesDialog
            categories={categories.data ?? []}
            onClose={() => setManaging(false)}
            onRemoved={(slug) => {
              if (slug === categorySlug) setParam('category', undefined);
            }}
          />
        </Suspense>
      )}

      {importPreview && (
        <ImportConfirmDialog
          preview={importPreview}
          pending={commit.isPending}
          error={actionError}
          onConfirm={confirmImport}
          onReview={() => navigate('/import', { state: { preview: importPreview } })}
          onClose={() => {
            setImportPreview(null);
            setActionError(null);
          }}
        />
      )}
    </div>
  );
}
