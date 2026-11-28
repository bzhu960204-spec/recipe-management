package com.kitchenledger.web.dto;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.kitchenledger.domain.NutritionSource;
import com.kitchenledger.domain.Recipe;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;

import java.math.BigDecimal;
import java.util.Objects;
import java.util.stream.Stream;

/**
 * An estimate per serving (docs/improvement/designs/nutrition.md). Every value may be missing. Used for
 * writing (editor, import, saving an estimate) and reading (recipe detail) alike.
 */
public record Nutrition(
        @DecimalMin("0") @DecimalMax(MAX) BigDecimal kcal,
        @DecimalMin("0") @DecimalMax(MAX) BigDecimal proteinG,
        @DecimalMin("0") @DecimalMax(MAX) BigDecimal fatG,
        @DecimalMin("0") @DecimalMax(MAX) BigDecimal carbsG,
        @DecimalMin("0") @DecimalMax(MAX) BigDecimal fiberG,
        @DecimalMin("0") @DecimalMax(MAX) BigDecimal sodiumMg,
        /** Null on a write means "work it out": unchanged numbers keep theirs, edited ones become MANUAL. */
        NutritionSource source) {

    /** Fits DECIMAL(8,1) with room to spare; far beyond any real dish. */
    public static final String MAX = "999999";

    @JsonIgnore
    public boolean isEmpty() {
        return values().allMatch(Objects::isNull);
    }

    public Nutrition withSource(NutritionSource replacement) {
        return new Nutrition(kcal, proteinG, fatG, carbsG, fiberG, sodiumMg, replacement);
    }

    public Stream<BigDecimal> values() {
        return Stream.of(kcal, proteinG, fatG, carbsG, fiberG, sodiumMg);
    }

    /** Null when the recipe has no nutrition at all. */
    public static Nutrition from(Recipe recipe) {
        Nutrition nutrition = new Nutrition(
                recipe.getNutritionKcal(), recipe.getNutritionProteinG(), recipe.getNutritionFatG(),
                recipe.getNutritionCarbsG(), recipe.getNutritionFiberG(), recipe.getNutritionSodiumMg(),
                recipe.getNutritionSource());
        return nutrition.isEmpty() ? null : nutrition;
    }
}
