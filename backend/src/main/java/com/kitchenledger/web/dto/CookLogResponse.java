package com.kitchenledger.web.dto;

import com.kitchenledger.domain.Category;
import com.kitchenledger.domain.CookLog;
import com.kitchenledger.domain.Recipe;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record CookLogResponse(
        Long id,
        Long recipeId,
        LocalDate cookedOn,
        Integer rating,
        BigDecimal servings,
        String notes,
        String imageKey,
        Instant createdAt,
        Instant updatedAt) {

    public static CookLogResponse from(CookLog log) {
        return new CookLogResponse(
                log.getId(),
                log.getRecipe().getId(),
                log.getCookedOn(),
                log.getRating(),
                log.getServings(),
                log.getNotes(),
                log.getImageKey(),
                log.getCreatedAt(),
                log.getUpdatedAt());
    }

    /** {@code removedFromWantToCook} tells the UI to offer an undo for the automatic un-flagging. */
    public record Created(CookLogResponse log, boolean removedFromWantToCook) {
    }

    /** A log across all recipes, for the stats page; carries what it shows of the recipe. */
    public record Entry(
            Long id,
            Long recipeId,
            String recipeTitle,
            String recipeImageKey,
            String recipeImageUrl,
            Long categoryId,
            String categoryName,
            LocalDate cookedOn,
            Integer rating,
            BigDecimal servings) {

        public static Entry from(CookLog log) {
            Recipe recipe = log.getRecipe();
            Category category = recipe.getCategory();
            return new Entry(log.getId(), recipe.getId(), recipe.getTitle(), recipe.getImageKey(), recipe.getImageUrl(),
                    category == null ? null : category.getId(), category == null ? null : category.getName(),
                    log.getCookedOn(), log.getRating(), log.getServings());
        }
    }
}
