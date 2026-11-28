package com.kitchenledger.web.dto;

import com.kitchenledger.domain.RecipeIngredient;
import com.kitchenledger.domain.RecipeStep;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;

public record StepResponse(
        Long id,
        int sortOrder,
        String section,
        String title,
        String instruction,
        Integer durationSeconds,
        BigDecimal temperatureC,
        Integer videoSeconds,
        String imageUrl,
        String imageKey,
        List<Long> usedIngredientIds) {

    public static StepResponse from(RecipeStep step) {
        return new StepResponse(
                step.getId(),
                step.getSortOrder(),
                step.getSection(),
                step.getTitle(),
                step.getInstruction(),
                step.getDurationSeconds(),
                step.getTemperatureC(),
                step.getVideoSeconds(),
                step.getImageUrl(),
                step.getImageKey(),
                // The links are a set with no database order; recipe order keeps chips stable across reloads.
                step.getUsedIngredients().stream()
                        .sorted(Comparator.comparingInt(RecipeIngredient::getSortOrder)
                                .thenComparing(RecipeIngredient::getId))
                        .map(RecipeIngredient::getId)
                        .toList());
    }
}
