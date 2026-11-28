package com.kitchenledger.web.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

/** One decision per previewed recipe; the whole batch is saved (or rolled back) together. */
public record ImportCommitRequest(@NotEmpty List<@Valid Item> items) {

    public enum Action {
        CREATE,
        /** Overwrite {@code targetId} with the imported content, keeping the cook's own data. */
        REPLACE,
        SKIP
    }

    /** {@code recipe} may be omitted for SKIP; {@code targetId} is required for REPLACE. */
    public record Item(@Valid RecipeUpsertRequest recipe, @NotNull Action action, Long targetId) {
    }
}
