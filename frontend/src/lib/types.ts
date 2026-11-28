export type Role = 'USER' | 'ADMIN';
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type SourceType = 'VIDEO' | 'WEB' | 'BOOK' | 'ORIGINAL';
export type ThemeId = 'fresh' | 'editorial' | 'minimal';
export type ThemeMode = 'light' | 'dark';

export interface User {
  id: number;
  username: string;
  email?: string | null;
  displayName?: string | null;
  role: Role;
  themeId: ThemeId;
  themeMode: ThemeMode;
  enabled: boolean;
  createdAt: string;
}

export interface LoginResponse {
  token: string;
  expiresInSeconds: number;
  user: User;
}

export interface CategoryRef {
  id: number;
  name: string;
  slug: string;
}

export interface Category extends CategoryRef {
  colorToken?: string | null;
  coverImageKey?: string | null;
  recipeCount: number;
}

export interface Ingredient {
  id: number;
  sortOrder: number;
  section?: string | null;
  refKey?: string | null;
  quantityMin: number | null;
  quantityMax: number | null;
  unit: string | null;
  canonicalUnit?: string | null;
  name: string;
  note?: string | null;
  rawText?: string | null;
  scalable: boolean;
  optional: boolean;
}

export interface Step {
  id: number;
  sortOrder: number;
  section?: string | null;
  title?: string | null;
  instruction: string;
  durationSeconds: number | null;
  temperatureC: number | null;
  /** Where the step starts in the source video, in seconds. Omitted by the API when unset. */
  videoSeconds?: number | null;
  imageUrl?: string | null;
  imageKey?: string | null;
  usedIngredientIds: number[];
}

export interface RecipeSummary {
  id: number;
  title: string;
  sourceName?: string | null;
  sourceType?: SourceType | null;
  imageUrl?: string | null;
  imageKey?: string | null;
  totalMinutes: number | null;
  difficulty: Difficulty | null;
  favorite: boolean;
  /** On the "want to cook" shortlist; cleared automatically when a cook is logged. */
  wantToCook: boolean;
  ingredientCount: number;
  cookCount: number;
  /** ISO date (yyyy-mm-dd) of the most recent cooking log; absent when never cooked. */
  lastCookedOn?: string | null;
  category?: CategoryRef | null;
  updatedAt: string;
  /** Present only when the list is searched by ingredients on hand. */
  matchedCount?: number;
  missingCount?: number;
  /** Up to five missing ingredient names, pantry staples and optional ones excluded. */
  missing?: string[];
}

export interface RecipeDetail extends Omit<RecipeSummary, 'ingredientCount'> {
  description?: string | null;
  sourceUrl?: string | null;
  baseServings: number | null;
  servingUnit?: string | null;
  prepMinutes: number | null;
  cookMinutes: number | null;
  personalNotes?: string | null;
  /** Advice that came with the source; separate from the cook's own personalNotes. */
  tips?: string | null;
  /** Per serving (the whole recipe when baseServings is unset); absent when there is none. */
  nutrition?: Nutrition | null;
  ingredients: Ingredient[];
  steps: Step[];
  createdAt: string;
}

/** Where nutrition numbers came from. All of them are estimates. */
export type NutritionSource = 'IMPORTED' | 'ESTIMATED' | 'MANUAL';

export interface Nutrition {
  kcal?: number | null;
  proteinG?: number | null;
  fatG?: number | null;
  carbsG?: number | null;
  fiberG?: number | null;
  sodiumMg?: number | null;
  /** On a write, null lets the server decide: unchanged numbers keep theirs, edited ones become MANUAL. */
  source?: NutritionSource | null;
}

/** A preview from the built-in LLM; saved only when the cook accepts it. */
export interface NutritionEstimate {
  nutrition: Nutrition;
  model: string;
  elapsedMs: number;
}

export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
}

export interface ShoppingItem {
  id: number;
  name: string;
  quantity?: number | null;
  unit?: string | null;
  checked: boolean;
  note?: string | null;
  sources: Array<{ id: number; title: string }>;
}

export type MealSlot = 'BREAKFAST' | 'LUNCH' | 'DINNER';

/** A dish planned for a meal. Free text ("Takeaway") when `recipeId` is absent. Dates are yyyy-mm-dd. */
export interface MealPlanEntry {
  id: number;
  planDate: string;
  slot: MealSlot;
  sortOrder: number;
  recipeId?: number | null;
  title: string;
  imageKey?: string | null;
  imageUrl?: string | null;
  totalMinutes?: number | null;
  servings?: number | null;
  baseServings?: number | null;
  servingUnit?: string | null;
  /** Set once the meal was logged as cooked from the plan. */
  cookLogId?: number | null;
  cookedOn?: string | null;
  /** When its ingredients went on the shopping list. */
  shoppedAt?: string | null;
}

/** One time a recipe was cooked. `cookedOn` is an ISO date (yyyy-mm-dd). */
export interface CookLog {
  id: number;
  recipeId: number;
  cookedOn: string;
  rating?: number | null;
  servings?: number | null;
  notes?: string | null;
  imageKey?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One log from `GET /api/cooks`, across all recipes, with what the stats page shows of its recipe. */
export interface CookLogEntry {
  id: number;
  recipeId: number;
  recipeTitle: string;
  recipeImageKey?: string | null;
  recipeImageUrl?: string | null;
  categoryId?: number | null;
  categoryName?: string | null;
  cookedOn: string;
  rating?: number | null;
  servings?: number | null;
}

export interface CookLogInput {
  cookedOn: string;
  rating: number | null;
  servings: number | null;
  notes: string | null;
}

export interface CookLogCreated {
  log: CookLog;
  removedFromWantToCook: boolean;
}

/** `path` points into the parsed recipe (e.g. `ingredients[2].quantity`); null when nothing to point at. */
export interface ImportWarning {
  message: string;
  path: string | null;
}

export interface ImportDuplicate {
  recipeId: number;
  title: string;
  matchedBy: 'SOURCE' | 'TITLE';
}

export interface ImportPreviewItem {
  index: number;
  recipe: RecipeUpsert;
  warnings: ImportWarning[];
  duplicates: ImportDuplicate[];
}

export interface ImportPreview {
  recipeCount: number;
  items: ImportPreviewItem[];
}

/** Whether built-in extraction is set up (Settings → LLM), and with which model. */
export interface LlmStatus {
  enabled: boolean;
  model?: string | null;
}

/** A preview made by the built-in LLM, plus the JSON it came from and how long the model took. */
export interface ImportExtractResult extends ImportPreview {
  json: string;
  model: string;
  elapsedMs: number;
}

/** A YouTube video's subtitles as "[m:ss] …" lines for the source box. `auto`: YouTube's automatic captions. */
export interface Subtitles {
  videoId: string;
  text: string;
  language: string;
  languageLabel: string;
  auto: boolean;
  title?: string | null;
  channel?: string | null;
  lineCount: number;
}

export type ImportAction = 'CREATE' | 'REPLACE' | 'SKIP';

export interface ImportCommitItem {
  recipe?: RecipeUpsert;
  action: ImportAction;
  targetId?: number;
}

export interface ImportCommitResult {
  created: Array<{ id: number; title: string }>;
  replaced: Array<{ id: number; title: string }>;
  skipped: number;
}

export interface RecipeUpsert {
  title: string;
  description?: string | null;
  source?: { url?: string | null; name?: string | null; type?: SourceType | null } | null;
  imageUrl?: string | null;
  imageKey?: string | null;
  servings?: { amount: number | null; unit?: string | null } | null;
  times?: { prepMinutes?: number | null; cookMinutes?: number | null; totalMinutes?: number | null } | null;
  difficulty?: Difficulty | null;
  favorite?: boolean | null;
  /** The cook's personal notes. */
  notes?: string | null;
  tips?: string | null;
  category?: string | null;
  ingredients?: Array<{
    ref?: string | null;
    section?: string | null;
    quantity?: number | null;
    quantityMax?: number | null;
    unit?: string | null;
    name: string;
    note?: string | null;
    rawText?: string | null;
    scalable?: boolean | null;
    optional?: boolean | null;
  }>;
  steps?: Array<{
    section?: string | null;
    title?: string | null;
    instruction: string;
    durationSeconds?: number | null;
    temperatureC?: number | null;
    videoSeconds?: number | null;
    imageUrl?: string | null;
    uses?: string[];
  }>;
  importPayload?: string | null;
  nutrition?: Nutrition | null;
}

/** The schema text is absent in the history index, which carries metadata only. */
export interface TemplateVersion {
  versionNo: number;
  schema?: string | null;
  example?: string | null;
  changelog?: string | null;
  createdAt: string;
}

export interface TemplateSummary {
  id: number;
  name: string;
  slug: string;
  description?: string | null;
  currentVersionNo: number;
  builtin: boolean;
  archived: boolean;
  versionCount: number;
  updatedAt: string;
}

export interface Template extends Omit<TemplateSummary, 'versionCount'> {
  version: TemplateVersion;
  versions: TemplateVersion[];
}
