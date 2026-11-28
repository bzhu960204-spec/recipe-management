package com.kitchenledger.web;

import com.kitchenledger.domain.Difficulty;
import com.kitchenledger.repository.SearchText;
import com.kitchenledger.security.CurrentUser;
import com.kitchenledger.service.ImageStorageService;
import com.kitchenledger.service.NutritionEstimateService;
import com.kitchenledger.service.RecipeService;
import com.kitchenledger.service.SourceThumbnailService;
import com.kitchenledger.web.dto.Nutrition;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeSummaryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.error.NotFoundException;
import jakarta.validation.Valid;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/recipes")
public class RecipeController {

    private static final int MAX_PAGE_SIZE = 200;

    private final RecipeService recipeService;
    private final ImageStorageService imageStorage;
    private final SourceThumbnailService sourceThumbnails;
    private final NutritionEstimateService nutritionEstimates;

    public RecipeController(
            RecipeService recipeService, ImageStorageService imageStorage, SourceThumbnailService sourceThumbnails,
            NutritionEstimateService nutritionEstimates) {
        this.recipeService = recipeService;
        this.imageStorage = imageStorage;
        this.sourceThumbnails = sourceThumbnails;
        this.nutritionEstimates = nutritionEstimates;
    }

    @GetMapping
    public Page<RecipeSummaryResponse> search(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Boolean favorite,
            @RequestParam(required = false) Difficulty difficulty,
            @RequestParam(required = false) Integer maxMinutes,
            @RequestParam(required = false) Boolean wantToCook,
            @RequestParam(required = false) Boolean neverCooked,
            @RequestParam(required = false) String have,
            @RequestParam(required = false) String ignore,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size,
            @RequestParam(defaultValue = "updatedAt,desc") String sort) {

        RecipeService.SearchFilters filters =
                filters(q, category, favorite, difficulty, maxMinutes, wantToCook, neverCooked, have, ignore);
        return recipeService.search(
                CurrentUser.requireId(), filters,
                PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), MAX_PAGE_SIZE), parseSort(sort)));
    }

    /** "Surprise me": one recipe id from the same filters as the list, avoiding the recently shown ones. */
    @GetMapping("/random")
    public RandomResponse random(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) Boolean favorite,
            @RequestParam(required = false) Difficulty difficulty,
            @RequestParam(required = false) Integer maxMinutes,
            @RequestParam(required = false) Boolean wantToCook,
            @RequestParam(required = false) Boolean neverCooked,
            @RequestParam(required = false) String have,
            @RequestParam(required = false) String ignore,
            @RequestParam(required = false) List<Long> exclude) {

        RecipeService.SearchFilters filters =
                filters(q, category, favorite, difficulty, maxMinutes, wantToCook, neverCooked, have, ignore);
        return recipeService.randomId(CurrentUser.requireId(), filters, exclude == null ? List.of() : exclude)
                .map(RandomResponse::new)
                .orElseThrow(() -> new NotFoundException("No recipes match the current filters"));
    }

    private static RecipeService.SearchFilters filters(
            String q, String category, Boolean favorite, Difficulty difficulty, Integer maxMinutes,
            Boolean wantToCook, Boolean neverCooked, String have, String ignore) {
        return new RecipeService.SearchFilters(q, category, favorite, difficulty, maxMinutes, wantToCook,
                neverCooked, SearchText.terms(have), SearchText.terms(ignore));
    }

    @GetMapping("/{id}")
    public RecipeDetailResponse get(@PathVariable Long id) {
        return recipeService.get(CurrentUser.requireId(), id);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public RecipeDetailResponse create(@Valid @RequestBody RecipeUpsertRequest request) {
        return recipeService.create(CurrentUser.requireId(), request);
    }

    @PutMapping("/{id}")
    public RecipeDetailResponse update(@PathVariable Long id, @Valid @RequestBody RecipeUpsertRequest request) {
        return recipeService.update(CurrentUser.requireId(), id, request);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        recipeService.delete(CurrentUser.requireId(), id);
    }

    @PutMapping("/{id}/favorite")
    public RecipeDetailResponse setFavorite(@PathVariable Long id, @RequestBody FavoriteRequest request) {
        return recipeService.setFavorite(CurrentUser.requireId(), id, request.favorite());
    }

    @PutMapping("/{id}/want-to-cook")
    public RecipeDetailResponse setWantToCook(@PathVariable Long id, @RequestBody WantToCookRequest request) {
        return recipeService.setWantToCook(CurrentUser.requireId(), id, request.wantToCook());
    }

    @PutMapping("/{id}/notes")
    public RecipeDetailResponse setNotes(@PathVariable Long id, @RequestBody NotesRequest request) {
        return recipeService.setNotes(CurrentUser.requireId(), id, request.notes());
    }

    /** A preview from the built-in LLM; nothing is saved until the page PUTs it back. */
    @PostMapping("/{id}/nutrition/estimate")
    public NutritionEstimateService.Estimate estimateNutrition(@PathVariable Long id) {
        return nutritionEstimates.estimate(CurrentUser.requireId(), id);
    }

    /** Saves just the nutrition (e.g. an accepted estimate); an empty body clears it. */
    @PutMapping("/{id}/nutrition")
    public RecipeDetailResponse setNutrition(@PathVariable Long id, @Valid @RequestBody Nutrition nutrition) {
        return recipeService.setNutrition(CurrentUser.requireId(), id, nutrition);
    }

    @PostMapping("/{id}/image")
    public RecipeDetailResponse uploadImage(@PathVariable Long id, @RequestPart("file") MultipartFile file) {
        Long ownerId = CurrentUser.requireId();
        // Confirm ownership before writing anything to disk.
        recipeService.get(ownerId, id);
        return recipeService.setImageKey(ownerId, id, imageStorage.store(file));
    }

    @PostMapping("/{id}/image/from-source")
    public RecipeDetailResponse imageFromSource(@PathVariable Long id) {
        Long ownerId = CurrentUser.requireId();
        // The download can take seconds, so it runs before (not inside) the transaction that saves the key.
        String sourceUrl = recipeService.get(ownerId, id).sourceUrl();
        String key = imageStorage.store(sourceThumbnails.fetchYouTubeThumbnail(sourceUrl));
        return recipeService.setImageKey(ownerId, id, key);
    }

    @DeleteMapping("/{id}/image")
    public RecipeDetailResponse removeImage(@PathVariable Long id) {
        return recipeService.setImageKey(CurrentUser.requireId(), id, null);
    }

    private Sort parseSort(String sort) {
        String[] parts = sort.split(",", 2);
        String property = switch (parts[0]) {
            case "title", "totalMinutes", "createdAt", "lastCookedOn", "cookCount" -> parts[0];
            default -> "updatedAt";
        };
        Sort.Direction direction = parts.length > 1 && parts[1].equalsIgnoreCase("asc")
                ? Sort.Direction.ASC
                : Sort.Direction.DESC;
        // NULLs (e.g. recipes without a time) sort last via hibernate.order_by.default_null_ordering.
        // The tie-break keeps pages stable when many rows share a value (every never-cooked recipe has 0).
        Sort primary = Sort.by(direction, property);
        return property.equals("updatedAt") ? primary : primary.and(Sort.by(Sort.Direction.DESC, "updatedAt"));
    }

    public record FavoriteRequest(boolean favorite) {
    }

    public record RandomResponse(Long id) {
    }

    public record WantToCookRequest(boolean wantToCook) {
    }

    public record NotesRequest(String notes) {
    }
}
