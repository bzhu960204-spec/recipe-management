package com.kitchenledger.web.dto;

import com.kitchenledger.domain.CookLog;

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

    /** A log across all recipes, for stats and (later) meal planning; carries the recipe title. */
    public record Entry(
            Long id, Long recipeId, String recipeTitle, LocalDate cookedOn, Integer rating, BigDecimal servings) {

        public static Entry from(CookLog log) {
            return new Entry(log.getId(), log.getRecipe().getId(), log.getRecipe().getTitle(), log.getCookedOn(),
                    log.getRating(), log.getServings());
        }
    }
}
