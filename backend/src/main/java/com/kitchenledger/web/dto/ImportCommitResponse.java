package com.kitchenledger.web.dto;

import java.util.List;

public record ImportCommitResponse(List<RecipeRef> created, List<RecipeRef> replaced, int skipped) {

    public record RecipeRef(Long id, String title) {
    }
}
