package com.kitchenledger.service;

import com.kitchenledger.domain.Difficulty;
import com.kitchenledger.domain.NutritionSource;
import com.kitchenledger.domain.Recipe;
import com.kitchenledger.domain.RecipeIngredient;
import com.kitchenledger.domain.RecipeStep;
import com.kitchenledger.domain.User;
import com.kitchenledger.repository.CookLogRepository;
import com.kitchenledger.repository.MealPlanEntryRepository;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.repository.RecipeSpecifications;
import com.kitchenledger.repository.UserRepository;
import com.kitchenledger.service.ingredient.UnitNormalizer;
import com.kitchenledger.web.dto.ImportCommitRequest;
import com.kitchenledger.web.dto.ImportCommitResponse;
import com.kitchenledger.web.dto.Nutrition;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeSummaryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Root;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.query.QueryUtils;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import java.util.stream.Stream;

@Service
public class RecipeService {

    private final RecipeRepository recipeRepository;
    private final CookLogRepository cookLogRepository;
    private final MealPlanEntryRepository mealPlanRepository;
    private final UserRepository userRepository;
    private final CategoryService categoryService;
    private final ImageStorageService imageStorage;
    private final EntityManager entityManager;

    public RecipeService(
            RecipeRepository recipeRepository,
            CookLogRepository cookLogRepository,
            MealPlanEntryRepository mealPlanRepository,
            UserRepository userRepository,
            CategoryService categoryService,
            ImageStorageService imageStorage,
            EntityManager entityManager) {
        this.recipeRepository = recipeRepository;
        this.cookLogRepository = cookLogRepository;
        this.mealPlanRepository = mealPlanRepository;
        this.userRepository = userRepository;
        this.categoryService = categoryService;
        this.imageStorage = imageStorage;
        this.entityManager = entityManager;
    }

    /** Optional filters; null (or an empty list) means "no constraint". */
    public record SearchFilters(
            String query,
            String categorySlug,
            Boolean favorite,
            Difficulty difficulty,
            Integer maxMinutes,
            Boolean wantToCook,
            Boolean neverCooked,
            /** Ingredients on hand; when present, results are ranked by how well they match. */
            List<String> have,
            /** Pantry staples that never count as missing. */
            List<String> ignore) {

        public static SearchFilters of(String query) {
            return new SearchFilters(query, null, null, null, null, null, null, List.of(), List.of());
        }

        Specification<Recipe> toSpecification(Long ownerId) {
            // Each factory returns null when its filter is not set; Spring Data 4 rejects null in and().
            return Specification.allOf(Stream.of(
                            RecipeSpecifications.ownedBy(ownerId),
                            RecipeSpecifications.matchesText(query),
                            RecipeSpecifications.hasCategorySlug(categorySlug),
                            RecipeSpecifications.favoriteOnly(favorite),
                            RecipeSpecifications.hasDifficulty(difficulty),
                            RecipeSpecifications.maxTotalMinutes(maxMinutes),
                            RecipeSpecifications.wantToCookOnly(wantToCook),
                            RecipeSpecifications.neverCookedOnly(neverCooked))
                    .filter(Objects::nonNull)
                    .toList());
        }
    }

    @Transactional(readOnly = true)
    public Page<RecipeSummaryResponse> search(Long ownerId, SearchFilters filters, Pageable pageable) {
        if (filters.have() != null && !filters.have().isEmpty()) {
            return searchByIngredients(ownerId, filters, pageable);
        }
        return recipeRepository.findAll(filters.toSpecification(ownerId), pageable).map(RecipeSummaryResponse::from);
    }

    /**
     * Ranks by ingredients on hand. The other filters still apply in SQL; scoring, ordering and paging
     * happen in memory over just (recipe id, ingredient name) pairs, which suits a personal library.
     * The requested sort only breaks ties.
     */
    private Page<RecipeSummaryResponse> searchByIngredients(Long ownerId, SearchFilters filters, Pageable pageable) {
        List<IngredientMatcher.Match> ranked = rank(ownerId, filters, pageable.getSort());
        if (ranked.isEmpty()) {
            return Page.empty(pageable);
        }
        int from = (int) Math.min(pageable.getOffset(), ranked.size());
        List<IngredientMatcher.Match> page = ranked.subList(from, Math.min(from + pageable.getPageSize(), ranked.size()));
        Map<Long, Recipe> recipes = new HashMap<>();
        recipeRepository.findByIdIn(page.stream().map(IngredientMatcher.Match::recipeId).toList())
                .forEach(recipe -> recipes.put(recipe.getId(), recipe));

        List<RecipeSummaryResponse> content = page.stream()
                .map(match -> RecipeSummaryResponse.from(recipes.get(match.recipeId()))
                        .withMatch(match.matchedCount(), match.missingCount(), match.missing()))
                .toList();
        return new PageImpl<>(content, pageable, ranked.size());
    }

    /**
     * A random recipe within the same filters as the list (with ingredients on hand, only recipes that
     * match at least one). Recently shown ones ({@code exclude}) are skipped while anything else is
     * left; when everything has been shown, they are allowed again.
     */
    @Transactional(readOnly = true)
    public Optional<Long> randomId(Long ownerId, SearchFilters filters, List<Long> exclude) {
        if (filters.have() != null && !filters.have().isEmpty()) {
            List<Long> matching = rank(ownerId, filters, Sort.unsorted()).stream()
                    .map(IngredientMatcher.Match::recipeId).toList();
            List<Long> fresh = matching.stream().filter(id -> !exclude.contains(id)).toList();
            List<Long> pool = fresh.isEmpty() ? matching : fresh;
            return pool.isEmpty()
                    ? Optional.empty()
                    : Optional.of(pool.get(ThreadLocalRandom.current().nextInt(pool.size())));
        }

        Specification<Recipe> spec = filters.toSpecification(ownerId);
        Specification<Recipe> notExcluded = RecipeSpecifications.idNotIn(exclude);
        Specification<Recipe> fresh = notExcluded == null ? spec : spec.and(notExcluded);
        long count = recipeRepository.count(fresh);
        if (count == 0) {
            fresh = spec;
            count = recipeRepository.count(spec);
        }
        if (count == 0) {
            return Optional.empty();
        }
        int offset = ThreadLocalRandom.current().nextInt((int) Math.min(count, Integer.MAX_VALUE));
        return recipeRepository.findAll(fresh, PageRequest.of(offset, 1, Sort.by("id")))
                .stream().findFirst().map(Recipe::getId);
    }

    /** Recipes passing the SQL filters that match at least one ingredient on hand, best match first. */
    private List<IngredientMatcher.Match> rank(Long ownerId, SearchFilters filters, Sort tieBreak) {
        List<Long> candidates = ids(filters.toSpecification(ownerId), tieBreak);
        if (candidates.isEmpty()) {
            return List.of();
        }
        Map<Long, Integer> position = new HashMap<>();
        for (int index = 0; index < candidates.size(); index++) {
            position.put(candidates.get(index), index);
        }
        return IngredientMatcher.rank(
                candidates, recipeRepository.findIngredientNames(candidates), filters.have(),
                filters.ignore() == null ? List.of() : filters.ignore(), Comparator.comparing(position::get));
    }

    private List<Long> ids(Specification<Recipe> spec, Sort sort) {
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<Recipe> root = query.from(Recipe.class);
        query.select(root.get("id")).where(spec.toPredicate(root, query, cb));
        query.orderBy(QueryUtils.toOrders(sort, root, cb));
        return entityManager.createQuery(query).getResultList();
    }

    @Transactional(readOnly = true)
    public RecipeDetailResponse get(Long ownerId, Long recipeId) {
        return RecipeDetailResponse.from(require(ownerId, recipeId));
    }

    @Transactional
    public RecipeDetailResponse create(Long ownerId, RecipeUpsertRequest request) {
        User owner = userRepository.findById(ownerId)
                .orElseThrow(() -> new NotFoundException("User not found"));
        return RecipeDetailResponse.from(insert(owner, request));
    }

    /**
     * All-or-nothing: one bad recipe in an import rolls back the whole batch, so a retry never duplicates.
     * REPLACE overwrites the imported content but keeps what the cook added: notes, favourite and photo.
     */
    @Transactional
    public ImportCommitResponse commitImport(Long ownerId, List<ImportCommitRequest.Item> items) {
        User owner = userRepository.findById(ownerId)
                .orElseThrow(() -> new NotFoundException("User not found"));
        List<Recipe> created = new ArrayList<>();
        List<Recipe> replaced = new ArrayList<>();
        int skipped = 0;
        for (ImportCommitRequest.Item item : items) {
            if (item.action() == ImportCommitRequest.Action.SKIP) {
                skipped++;
                continue;
            }
            if (item.recipe() == null) {
                throw new BadRequestException("A recipe is required unless the item is skipped");
            }
            if (item.action() == ImportCommitRequest.Action.CREATE) {
                created.add(insert(owner, item.recipe()));
                continue;
            }
            if (item.targetId() == null) {
                throw new BadRequestException("Choose which recipe to replace");
            }
            Recipe target = require(ownerId, item.targetId());
            RecipeUpsertRequest merged = item.recipe()
                    .withPersonalData(target.getPersonalNotes(), target.isFavorite(), target.getImageKey());
            replaced.add(applyUpdate(target, merged, ownerId));
        }
        return new ImportCommitResponse(refs(created), refs(replaced), skipped);
    }

    @Transactional
    public RecipeDetailResponse update(Long ownerId, Long recipeId, RecipeUpsertRequest request) {
        return RecipeDetailResponse.from(applyUpdate(require(ownerId, recipeId), request, ownerId));
    }

    private Recipe applyUpdate(Recipe recipe, RecipeUpsertRequest request, Long ownerId) {
        String previousImageKey = recipe.getImageKey();
        apply(recipe, request, ownerId);
        if (previousImageKey != null && !previousImageKey.equals(recipe.getImageKey())) {
            imageStorage.deleteAfterCommit(previousImageKey);
        }
        // Flush so newly added ingredients get their ids before we read them for step.usedIngredientIds.
        return recipeRepository.saveAndFlush(recipe);
    }

    private static List<ImportCommitResponse.RecipeRef> refs(List<Recipe> recipes) {
        return recipes.stream().map(recipe -> new ImportCommitResponse.RecipeRef(recipe.getId(), recipe.getTitle()))
                .toList();
    }

    @Transactional
    public void delete(Long ownerId, Long recipeId) {
        Recipe recipe = require(ownerId, recipeId);
        String imageKey = recipe.getImageKey();
        // The database cascades the log rows; their photos have to be collected before they disappear.
        List<String> logImageKeys = cookLogRepository.findImageKeysByRecipeId(recipeId);
        // Planned meals outlive the recipe as free text under its name.
        mealPlanRepository.keepTitle(recipeId, recipe.getTitle());
        recipeRepository.delete(recipe);
        imageStorage.deleteAfterCommit(imageKey);
        logImageKeys.forEach(imageStorage::deleteAfterCommit);
    }

    @Transactional
    public RecipeDetailResponse setFavorite(Long ownerId, Long recipeId, boolean favorite) {
        Recipe recipe = require(ownerId, recipeId);
        recipe.setFavorite(favorite);
        return RecipeDetailResponse.from(recipe);
    }

    @Transactional
    public RecipeDetailResponse setWantToCook(Long ownerId, Long recipeId, boolean wantToCook) {
        Recipe recipe = require(ownerId, recipeId);
        recipe.setWantToCook(wantToCook);
        return RecipeDetailResponse.from(recipe);
    }

    @Transactional
    public RecipeDetailResponse setNotes(Long ownerId, Long recipeId, String notes) {
        Recipe recipe = require(ownerId, recipeId);
        recipe.setPersonalNotes(blankToNull(notes));
        return RecipeDetailResponse.from(recipe);
    }

    /** Saves (or, when empty, clears) just the nutrition, e.g. an estimate the cook accepted. */
    @Transactional
    public RecipeDetailResponse setNutrition(Long ownerId, Long recipeId, Nutrition nutrition) {
        Recipe recipe = require(ownerId, recipeId);
        applyNutrition(recipe, nutrition);
        return RecipeDetailResponse.from(recipeRepository.saveAndFlush(recipe));
    }

    @Transactional
    public RecipeDetailResponse setImageKey(Long ownerId, Long recipeId, String imageKey) {
        Recipe recipe = require(ownerId, recipeId);
        String previous = recipe.getImageKey();
        recipe.setImageKey(imageKey);
        if (previous != null && !previous.equals(imageKey)) {
            imageStorage.deleteAfterCommit(previous);
        }
        return RecipeDetailResponse.from(recipe);
    }

    private Recipe insert(User owner, RecipeUpsertRequest request) {
        Recipe recipe = new Recipe();
        recipe.setOwner(owner);
        apply(recipe, request, owner.getId());
        return recipeRepository.save(recipe);
    }

    private Recipe require(Long ownerId, Long recipeId) {
        // Scoping by owner here (not in the controller) is what makes cross-account access impossible.
        return recipeRepository.findByIdAndOwnerId(recipeId, ownerId)
                .orElseThrow(() -> new NotFoundException("Recipe not found"));
    }

    private void apply(Recipe recipe, RecipeUpsertRequest request, Long ownerId) {
        recipe.setTitle(request.title().trim());
        recipe.setDescription(blankToNull(request.description()));
        recipe.setImageUrl(blankToNull(request.imageUrl()));
        recipe.setImageKey(blankToNull(request.imageKey()));
        recipe.setDifficulty(request.difficulty());
        recipe.setPersonalNotes(blankToNull(request.notes()));
        recipe.setTips(blankToNull(request.tips()));
        if (request.favorite() != null) {
            recipe.setFavorite(request.favorite());
        }
        if (request.importPayload() != null) {
            recipe.setImportPayload(request.importPayload());
        }

        Optional.ofNullable(request.source()).ifPresentOrElse(source -> {
            recipe.setSourceUrl(blankToNull(source.url()));
            recipe.setSourceName(blankToNull(source.name()));
            recipe.setSourceType(source.type());
        }, () -> {
            recipe.setSourceUrl(null);
            recipe.setSourceName(null);
            recipe.setSourceType(null);
        });

        Optional.ofNullable(request.servings()).ifPresentOrElse(servings -> {
            recipe.setBaseServings(servings.amount());
            recipe.setServingUnit(blankToNull(servings.unit()));
        }, () -> {
            recipe.setBaseServings(null);
            recipe.setServingUnit(null);
        });

        applyTimes(recipe, request.times());
        applyNutrition(recipe, request.nutrition());

        recipe.setCategory(categoryService.resolveOrCreate(ownerId, request.category()));

        applyIngredientsAndSteps(recipe, request);
    }

    /**
     * Stores the numbers rounded to one decimal. Without an explicit source, numbers the recipe already
     * had keep their source and anything else counts as typed in by hand (MANUAL).
     */
    private static void applyNutrition(Recipe recipe, Nutrition nutrition) {
        if (nutrition == null || nutrition.isEmpty()) {
            setNutrition(recipe, new Nutrition(null, null, null, null, null, null, null));
            return;
        }
        Nutrition rounded = new Nutrition(round(nutrition.kcal()), round(nutrition.proteinG()),
                round(nutrition.fatG()), round(nutrition.carbsG()), round(nutrition.fiberG()),
                round(nutrition.sodiumMg()), nutrition.source());
        NutritionSource source = rounded.source();
        if (source == null) {
            Nutrition current = Nutrition.from(recipe);
            source = current != null && current.source() != null && sameValues(current, rounded)
                    ? current.source()
                    : NutritionSource.MANUAL;
        }
        setNutrition(recipe, rounded.withSource(source));
    }

    private static void setNutrition(Recipe recipe, Nutrition nutrition) {
        recipe.setNutritionKcal(nutrition.kcal());
        recipe.setNutritionProteinG(nutrition.proteinG());
        recipe.setNutritionFatG(nutrition.fatG());
        recipe.setNutritionCarbsG(nutrition.carbsG());
        recipe.setNutritionFiberG(nutrition.fiberG());
        recipe.setNutritionSodiumMg(nutrition.sodiumMg());
        recipe.setNutritionSource(nutrition.source());
    }

    private static boolean sameValues(Nutrition a, Nutrition b) {
        List<BigDecimal> left = a.values().toList();
        List<BigDecimal> right = b.values().toList();
        for (int index = 0; index < left.size(); index++) {
            BigDecimal x = left.get(index);
            BigDecimal y = right.get(index);
            if (x == null ? y != null : y == null || x.compareTo(y) != 0) {
                return false;
            }
        }
        return true;
    }

    private static BigDecimal round(BigDecimal value) {
        return value == null ? null : value.setScale(1, RoundingMode.HALF_UP);
    }

    private void applyTimes(Recipe recipe, RecipeUpsertRequest.TimesInput times) {
        if (times == null) {
            recipe.setPrepMinutes(null);
            recipe.setCookMinutes(null);
            recipe.setTotalMinutes(null);
            return;
        }
        recipe.setPrepMinutes(times.prepMinutes());
        recipe.setCookMinutes(times.cookMinutes());

        Integer total = times.totalMinutes();
        if (total == null && (times.prepMinutes() != null || times.cookMinutes() != null)) {
            total = orZero(times.prepMinutes()) + orZero(times.cookMinutes());
        }
        recipe.setTotalMinutes(total);
    }

    /**
     * Updates rows in place instead of replacing them: ingredients are matched by {@code refKey} and
     * steps by position, so their ids stay stable across edits (and across every auto-save). Anything
     * that points at an ingredient id — step links, ticked-off state, future shopping lists — survives.
     */
    private void applyIngredientsAndSteps(Recipe recipe, RecipeUpsertRequest request) {
        Map<String, RecipeIngredient> existingByRef = new HashMap<>();
        for (RecipeIngredient existing : recipe.getIngredients()) {
            if (existing.getRefKey() != null) {
                existingByRef.putIfAbsent(existing.getRefKey(), existing);
            }
        }

        List<RecipeIngredient> ingredients = new ArrayList<>();
        Map<String, RecipeIngredient> byRef = new LinkedHashMap<>();
        Map<String, RecipeIngredient> byName = new LinkedHashMap<>();

        List<RecipeUpsertRequest.IngredientInput> ingredientInputs =
                request.ingredients() == null ? List.of() : request.ingredients();

        int order = 0;
        for (RecipeUpsertRequest.IngredientInput input : ingredientInputs) {
            String name = input.name().trim();
            String ref = uniqueRef(byRef, blankToNull(input.ref()) == null ? Slugs.of(name) : input.ref().trim());

            RecipeIngredient ingredient = existingByRef.remove(ref);
            if (ingredient == null) {
                ingredient = new RecipeIngredient();
            }
            ingredient.setRefKey(ref);
            ingredient.setSortOrder(order++);
            ingredient.setSection(blankToNull(input.section()));
            ingredient.setQuantityMin(input.quantity());
            ingredient.setQuantityMax(input.quantityMax());
            ingredient.setUnit(blankToNull(input.unit()));
            ingredient.setCanonicalUnit(UnitNormalizer.canonical(input.unit()).orElse(null));
            ingredient.setName(name);
            ingredient.setNote(blankToNull(input.note()));
            ingredient.setRawText(blankToNull(input.rawText()));
            ingredient.setScalable(input.scalable() == null ? input.quantity() != null : input.scalable());
            ingredient.setOptional(Boolean.TRUE.equals(input.optional()));

            ingredients.add(ingredient);
            byRef.put(ref, ingredient);
            byName.putIfAbsent(name.toLowerCase(Locale.ROOT), ingredient);
        }
        recipe.replaceIngredients(ingredients);

        List<RecipeStep> existingSteps = new ArrayList<>(recipe.getSteps());
        List<RecipeUpsertRequest.StepInput> stepInputs = request.steps() == null ? List.of() : request.steps();
        List<RecipeStep> steps = new ArrayList<>();

        order = 0;
        for (RecipeUpsertRequest.StepInput input : stepInputs) {
            RecipeStep step = order < existingSteps.size() ? existingSteps.get(order) : new RecipeStep();
            step.setSortOrder(order++);
            step.setSection(blankToNull(input.section()));
            step.setTitle(blankToNull(input.title()));
            step.setInstruction(input.instruction().trim());
            step.setDurationSeconds(input.durationSeconds());
            step.setTemperatureC(input.temperatureC());
            step.setVideoSeconds(input.videoSeconds());
            step.setImageUrl(blankToNull(input.imageUrl()));

            step.getUsedIngredients().clear();
            if (input.uses() != null) {
                for (String reference : input.uses()) {
                    resolveReference(reference, byRef, byName).ifPresent(step.getUsedIngredients()::add);
                }
            }
            steps.add(step);
        }
        recipe.replaceSteps(steps);
    }

    /** Refs win; falling back to the ingredient name keeps looser LLM output usable. */
    private Optional<RecipeIngredient> resolveReference(
            String reference, Map<String, RecipeIngredient> byRef, Map<String, RecipeIngredient> byName) {
        if (reference == null || reference.isBlank()) {
            return Optional.empty();
        }
        String key = reference.trim();
        RecipeIngredient match = byRef.get(key);
        if (match == null) {
            match = byName.get(key.toLowerCase(Locale.ROOT));
        }
        if (match == null) {
            match = byRef.get(Slugs.of(key));
        }
        return Optional.ofNullable(match);
    }

    private String uniqueRef(Map<String, RecipeIngredient> taken, String candidate) {
        String ref = candidate;
        int suffix = 2;
        while (taken.containsKey(ref)) {
            ref = candidate + "-" + suffix++;
        }
        return ref;
    }

    private static int orZero(Integer value) {
        return value == null ? 0 : value;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
