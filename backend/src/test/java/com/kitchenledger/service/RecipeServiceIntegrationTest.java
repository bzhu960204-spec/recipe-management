package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.web.dto.IngredientResponse;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeSummaryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest.IngredientInput;
import com.kitchenledger.web.dto.RecipeUpsertRequest.StepInput;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RecipeServiceIntegrationTest extends IntegrationTestSupport {

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private RecipeRepository recipeRepository;

    private static IngredientInput ingredient(String ref, String name) {
        return new IngredientInput(ref, null, BigDecimal.ONE, null, "g", name, null, null, null, null);
    }

    private static StepInput step(String text, String... uses) {
        return new StepInput(null, null, text, null, null, null, List.of(uses));
    }

    private static RecipeUpsertRequest recipe(
            String title, String description, List<IngredientInput> ingredients, List<StepInput> steps) {
        return new RecipeUpsertRequest(title, description, null, null, null, null, null, null, null,
                null, null, null, ingredients, steps, null);
    }

    @Test
    @DisplayName("editing keeps ingredient and step ids stable and relinks steps")
    void updateKeepsIds() {
        Long owner = adminId();
        RecipeDetailResponse created = recipeService.create(owner, recipe("Stew", null,
                List.of(ingredient("beef", "Beef"), ingredient("onion", "Onion"), ingredient("salt", "Salt")),
                List.of(step("Brown the beef", "beef"), step("Add onion", "onion"))));

        Long beefId = idOf(created, "beef");
        Long onionId = idOf(created, "onion");
        Long firstStepId = created.steps().get(0).id();

        RecipeDetailResponse updated = recipeService.update(owner, created.id(), recipe("Stew", null,
                List.of(ingredient("onion", "Red onion"), ingredient("beef", "Beef"), ingredient("carrot", "Carrot")),
                List.of(step("Brown the beef well", "beef", "carrot"), step("Add onion", "onion"))));

        assertThat(updated.ingredients()).extracting(IngredientResponse::refKey)
                .containsExactly("onion", "beef", "carrot");
        assertThat(idOf(updated, "beef")).isEqualTo(beefId);
        assertThat(idOf(updated, "onion")).isEqualTo(onionId);
        assertThat(updated.ingredients().get(0).name()).isEqualTo("Red onion");
        assertThat(updated.steps().get(0).id()).isEqualTo(firstStepId);
        assertThat(updated.steps().get(0).usedIngredientIds())
                .containsExactlyInAnyOrder(beefId, idOf(updated, "carrot"));
    }

    @Test
    @DisplayName("a failing recipe rolls back the whole import batch")
    void createAllIsAtomic() {
        Long owner = adminId();
        long before = recipeRepository.count();
        RecipeUpsertRequest good = recipe("Good", null, List.of(ingredient("a", "Apple")), List.of());
        RecipeUpsertRequest tooLong = recipe("Bad", null, List.of(ingredient("b", "x".repeat(300))), List.of());

        assertThatThrownBy(() -> recipeService.createAll(owner, List.of(good, tooLong)))
                .isInstanceOf(RuntimeException.class);
        assertThat(recipeRepository.count()).isEqualTo(before);
    }

    @Test
    @DisplayName("search covers description and step text, and treats % literally")
    void searchScope() {
        Long owner = adminId();
        recipeService.create(owner, recipe("Plain toast", "Crunchy breakfast staple",
                List.of(ingredient("bread", "Bread")), List.of(step("Toast until golden"))));
        recipeService.create(owner, recipe("Cocoa 100% bar", null, List.of(), List.of()));

        assertThat(titles(search(owner, "breakfast"))).contains("Plain toast");
        assertThat(titles(search(owner, "golden"))).contains("Plain toast");
        assertThat(titles(search(owner, "100%"))).containsExactly("Cocoa 100% bar");
        assertThat(titles(search(owner, "%"))).containsExactly("Cocoa 100% bar");
    }

    @Test
    @DisplayName("list rows report the ingredient count and category")
    void summaryCounts() {
        Long owner = adminId();
        RecipeUpsertRequest request = new RecipeUpsertRequest("Counted", null, null, null, null, null, null,
                null, null, null, null, "Soups",
                List.of(ingredient("a", "A"), ingredient("b", "B")), List.of(), null);
        recipeService.create(owner, request);

        RecipeSummaryResponse summary = search(owner, "Counted").get(0);
        assertThat(summary.ingredientCount()).isEqualTo(2);
        assertThat(summary.category().name()).isEqualTo("Soups");
    }

    @Test
    @DisplayName("sorting by time puts recipes without a time last")
    void sortNullsLast() {
        Long owner = adminId();
        recipeService.create(owner, timed("Zz untimed", null));
        recipeService.create(owner, timed("Zz quick", 10));
        recipeService.create(owner, timed("Zz slow", 90));

        Sort quickest = Sort.by(Sort.Direction.ASC, "totalMinutes");
        List<String> titles = titles(recipeService.search(
                owner, "Zz", null, null, null, null, PageRequest.of(0, 50, quickest)).getContent());

        assertThat(titles).containsExactly("Zz quick", "Zz slow", "Zz untimed");
    }

    private static RecipeUpsertRequest timed(String title, Integer totalMinutes) {
        return new RecipeUpsertRequest(title, null, null, null, null, null,
                totalMinutes == null ? null : new RecipeUpsertRequest.TimesInput(null, null, totalMinutes),
                null, null, null, null, null, List.of(), List.of(), null);
    }

    private List<RecipeSummaryResponse> search(Long owner, String query) {
        return recipeService.search(owner, query, null, null, null, null, PageRequest.of(0, 50)).getContent();
    }

    private static List<String> titles(List<RecipeSummaryResponse> results) {
        return results.stream().map(RecipeSummaryResponse::title).toList();
    }

    private static Long idOf(RecipeDetailResponse recipe, String ref) {
        return recipe.ingredients().stream().filter(i -> ref.equals(i.refKey())).findFirst().orElseThrow().id();
    }
}
