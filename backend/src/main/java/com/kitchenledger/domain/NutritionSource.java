package com.kitchenledger.domain;

/** Where a recipe's nutrition numbers came from. All of them are estimates; this says whose. */
public enum NutritionSource {
    /** Came with the imported JSON (copied from the source, or estimated by the extracting model). */
    IMPORTED,
    /** Estimated afterwards by the built-in LLM from the ingredient list. */
    ESTIMATED,
    /** Typed in or corrected in the editor. */
    MANUAL
}
