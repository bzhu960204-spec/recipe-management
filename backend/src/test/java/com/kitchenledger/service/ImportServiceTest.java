package com.kitchenledger.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.kitchenledger.service.ingredient.IngredientParser;
import com.kitchenledger.web.dto.ImportPreviewResponse;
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

    @Test
    @DisplayName("a step's video time is read from videoSeconds or a videoTimestamp in either form")
    void videoTimesAreReadInEveryForm() {
        ImportPreviewResponse.Item item = importService.preview(importService.readJson("""
                {"title": "Fish", "ingredients": ["fish"], "steps": [
                  {"text": "Thaw", "videoSeconds": 42},
                  {"text": "Cut", "videoTimestamp": "2:15"},
                  {"text": "Fry", "videoTimestamp": "1:02:03"},
                  {"text": "Serve"},
                  {"text": "Eat", "videoTimestamp": "soon"}
                ]}
                """)).items().get(0);

        assertThat(item.recipe().steps())
                .extracting(RecipeUpsertRequest.StepInput::videoSeconds)
                .containsExactly(42, 135, 3723, null, null);
        assertThat(item.warnings()).containsExactly(new ImportPreviewResponse.Warning(
                "Step 5: could not read video time 'soon'", "steps[4].videoSeconds"));
    }

    @Test
    @DisplayName("warning paths point at the parsed row even after a skipped entry")
    void warningPathsFollowTheParsedRows() {
        ImportPreviewResponse.Item item = importService.preview(importService.readJson("""
                {"title": "Fish", "ingredients": [
                  {"quantity": 1},
                  {"name": "fish", "quantity": "some"}
                ], "steps": [{"title": "empty"}, {"text": "Fry", "videoTimestamp": "later"}]}
                """)).items().get(0);

        assertThat(item.warnings()).extracting(ImportPreviewResponse.Warning::path)
                .containsExactly(null, "ingredients[0].quantity", null, "steps[0].videoSeconds");
    }
}
