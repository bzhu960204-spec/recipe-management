package com.kitchenledger.web.dto;

import com.kitchenledger.domain.Category;
import com.kitchenledger.domain.Difficulty;
import com.kitchenledger.domain.Recipe;
import com.kitchenledger.domain.SourceType;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/** Shape used by the middle list column: cheap enough to render hundreds of rows. */
public record RecipeSummaryResponse(
        Long id,
        String title,
        String sourceName,
        SourceType sourceType,
        String imageUrl,
        String imageKey,
        Integer totalMinutes,
        Difficulty difficulty,
        boolean favorite,
        boolean wantToCook,
        int ingredientCount,
        int cookCount,
        LocalDate lastCookedOn,
        CategoryRef category,
        Instant updatedAt,
        /** Only set when searching by ingredients on hand ("have"); omitted from the JSON otherwise. */
        Integer matchedCount,
        Integer missingCount,
        List<String> missing) {

    public RecipeSummaryResponse withMatch(int matched, int missingTotal, List<String> missingNames) {
        return new RecipeSummaryResponse(id, title, sourceName, sourceType, imageUrl, imageKey, totalMinutes,
                difficulty, favorite, wantToCook, ingredientCount, cookCount, lastCookedOn, category, updatedAt,
                matched, missingTotal, missingNames);
    }

    public record CategoryRef(Long id, String name, String slug) {
        public static CategoryRef from(Category category) {
            return category == null ? null : new CategoryRef(category.getId(), category.getName(), category.getSlug());
        }
    }

    public static RecipeSummaryResponse from(Recipe recipe) {
        return new RecipeSummaryResponse(
                recipe.getId(),
                recipe.getTitle(),
                recipe.getSourceName(),
                recipe.getSourceType(),
                recipe.getImageUrl(),
                recipe.getImageKey(),
                recipe.getTotalMinutes(),
                recipe.getDifficulty(),
                recipe.isFavorite(),
                recipe.isWantToCook(),
                recipe.getIngredientCount(),
                recipe.getCookCount(),
                recipe.getLastCookedOn(),
                CategoryRef.from(recipe.getCategory()),
                recipe.getUpdatedAt(),
                null,
                null,
                null);
    }
}
