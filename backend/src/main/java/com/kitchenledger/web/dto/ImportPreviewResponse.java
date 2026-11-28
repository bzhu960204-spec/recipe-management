package com.kitchenledger.web.dto;

import java.util.List;

/**
 * Dry-run result. Nothing has been written at this point: the UI shows each recipe with its
 * warnings and possible duplicates so the user can correct the data and pick an action before committing.
 */
public record ImportPreviewResponse(int recipeCount, List<Item> items) {

    public record Item(int index, RecipeUpsertRequest recipe, List<Warning> warnings, List<Duplicate> duplicates) {

        public Item withDuplicates(List<Duplicate> found) {
            return new Item(index, recipe, warnings, found);
        }
    }

    /**
     * {@code path} points into the parsed {@code recipe} (e.g. {@code ingredients[2].quantity}), not the
     * original JSON, so skipped entries cannot shift it. Null when there is no field to point at.
     */
    public record Warning(String message, String path) {
    }

    public record Duplicate(Long recipeId, String title, MatchedBy matchedBy) {
    }

    public enum MatchedBy {
        SOURCE,
        TITLE
    }
}
