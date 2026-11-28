package com.kitchenledger.web.dto;

import java.util.List;

/**
 * The result of built-in extraction: exactly the fields of {@link ImportPreviewResponse}, plus the JSON the
 * preview was made from (for the paste box, so it can be read and fixed) and which model took how long.
 */
public record ImportExtractResponse(
        int recipeCount, List<ImportPreviewResponse.Item> items, String json, String model, long elapsedMs) {
}
