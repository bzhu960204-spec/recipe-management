package com.kitchenledger.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kitchenledger.service.ingredient.IngredientParser;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class ImportServiceTest {

    private final ImportService importService = new ImportService(new IngredientParser(), new ObjectMapper());

    private RecipeUpsertRequest importOne(String json) {
        return importService.preview(importService.readJson(json)).items().get(0).recipe();
    }

    @Test
    @DisplayName("an LLM's notes are source tips, not personal notes")
    void llmNotesBecomeTips() {
        RecipeUpsertRequest recipe = importOne("""
                {"title": "Fish", "notes": "Use cold water in the batter", "steps": ["Fry"], "ingredients": ["fish"]}
                """);

        assertThat(recipe.tips()).isEqualTo("Use cold water in the batter");
        assertThat(recipe.notes()).isNull();
    }

    @Test
    @DisplayName("the app's own export keeps notes as personal notes")
    void appExportNotesStayPersonal() {
        RecipeUpsertRequest recipe = importOne("""
                {"format": "kitchen-ledger/recipes", "version": 1, "recipes": [
                  {"title": "Fish", "notes": "Less salt next time", "tips": "Cold water", "steps": ["Fry"],
                   "ingredients": ["fish"]}
                ]}
                """);

        assertThat(recipe.notes()).isEqualTo("Less salt next time");
        assertThat(recipe.tips()).isEqualTo("Cold water");
    }
}
