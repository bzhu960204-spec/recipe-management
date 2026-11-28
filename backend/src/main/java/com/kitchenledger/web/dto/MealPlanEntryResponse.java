package com.kitchenledger.web.dto;

import com.kitchenledger.domain.MealPlanEntry;
import com.kitchenledger.domain.MealSlot;
import com.kitchenledger.domain.Recipe;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

/**
 * A planned dish. {@code title} is the recipe's current title, or the free text when {@code recipeId} is
 * null. {@code cookedOn} is set once the meal was logged as cooked.
 */
public record MealPlanEntryResponse(
        Long id,
        LocalDate planDate,
        MealSlot slot,
        int sortOrder,
        Long recipeId,
        String title,
        String imageKey,
        String imageUrl,
        Integer totalMinutes,
        BigDecimal servings,
        BigDecimal baseServings,
        String servingUnit,
        Long cookLogId,
        LocalDate cookedOn,
        Instant shoppedAt) {

    public static MealPlanEntryResponse from(MealPlanEntry entry) {
        Recipe recipe = entry.getRecipe();
        return new MealPlanEntryResponse(
                entry.getId(),
                entry.getPlanDate(),
                entry.getSlot(),
                entry.getSortOrder(),
                recipe == null ? null : recipe.getId(),
                recipe == null ? entry.getTitle() : recipe.getTitle(),
                recipe == null ? null : recipe.getImageKey(),
                recipe == null ? null : recipe.getImageUrl(),
                recipe == null ? null : recipe.getTotalMinutes(),
                entry.getServings(),
                recipe == null ? null : recipe.getBaseServings(),
                recipe == null ? null : recipe.getServingUnit(),
                entry.getCookLog() == null ? null : entry.getCookLog().getId(),
                entry.getCookLog() == null ? null : entry.getCookLog().getCookedOn(),
                entry.getShoppedAt());
    }
}
