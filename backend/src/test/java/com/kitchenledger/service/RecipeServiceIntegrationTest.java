package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.web.dto.ImportCommitRequest;
import com.kitchenledger.web.dto.ImportCommitResponse;
import com.kitchenledger.web.dto.IngredientResponse;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeSummaryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest.IngredientInput;
import com.kitchenledger.web.dto.RecipeUpsertRequest.StepInput;
import com.kitchenledger.web.dto.StepResponse;
import db.migration.V12__backfill_canonical_units;
import org.flywaydb.core.api.configuration.Configuration;
import org.flywaydb.core.api.migration.Context;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.Connection;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class RecipeServiceIntegrationTest extends IntegrationTestSupport {

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private RecipeRepository recipeRepository;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private DataSource dataSource;

    private static IngredientInput ingredient(String ref, String name) {
        return new IngredientInput(ref, null, BigDecimal.ONE, null, "g", name, null, null, null, null);
    }

    private static StepInput step(String text, String... uses) {
        return new StepInput(null, null, text, null, null, null, null, List.of(uses));
    }

    private static RecipeUpsertRequest recipe(
            String title, String description, List<IngredientInput> ingredients, List<StepInput> steps) {
        return new RecipeUpsertRequest(title, description, null, null, null, null, null, null, null,
                null, null, null, ingredients, steps, null, null);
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
    @DisplayName("a step lists the ingredients it uses in recipe order, not in id or load order")
    void stepIngredientsFollowRecipeOrder() {
        Long owner = adminId();
        RecipeDetailResponse created = recipeService.create(owner, recipe("Braise", null,
                List.of(ingredient("beef", "Beef"), ingredient("onion", "Onion"), ingredient("salt", "Salt")),
                List.of(step("Cook everything", "beef", "salt", "onion"))));
        // Reordering keeps the ids, so recipe order (salt, onion, beef) is now the reverse of id order.
        recipeService.update(owner, created.id(), recipe("Braise", null,
                List.of(ingredient("salt", "Salt"), ingredient("onion", "Onion"), ingredient("beef", "Beef")),
                List.of(step("Cook everything", "beef", "salt", "onion"))));

        RecipeDetailResponse reloaded = recipeService.get(owner, created.id());

        assertThat(reloaded.steps().get(0).usedIngredientIds())
                .containsExactly(idOf(created, "salt"), idOf(created, "onion"), idOf(created, "beef"));
    }

    @Test
    @DisplayName("a step's video time is stored and returned")
    void videoSecondsRoundTrip() {
        RecipeDetailResponse created = recipeService.create(adminId(), recipe("Fish", null, List.of(),
                List.of(new StepInput(null, null, "Fry", null, null, 135, null, List.of()), step("Serve"))));

        assertThat(created.steps()).extracting(StepResponse::videoSeconds)
                .containsExactly(135, null);
    }

    @Test
    @DisplayName("V12 fills in canonical units for rows saved before the unit was recognised")
    void backfillsCanonicalUnits() throws Exception {
        RecipeDetailResponse created = recipeService.create(adminId(), recipe("Batter", null,
                List.of(new IngredientInput("starch", null, BigDecimal.ONE, null, "杯", "Starch",
                        null, null, null, null)),
                List.of()));
        Long ingredientId = created.ingredients().get(0).id();
        jdbc.update("UPDATE recipe_ingredients SET canonical_unit = NULL WHERE id = ?", ingredientId);

        try (Connection connection = dataSource.getConnection()) {
            new V12__backfill_canonical_units().migrate(new Context() {
                @Override
                public Configuration getConfiguration() {
                    return null;
                }

                @Override
                public Connection getConnection() {
                    return connection;
                }
            });
        }

        assertThat(jdbc.queryForObject(
                "SELECT canonical_unit FROM recipe_ingredients WHERE id = ?", String.class, ingredientId))
                .isEqualTo("cup");
    }

    @Test
    @DisplayName("a failing recipe rolls back the whole import batch")
    void commitImportIsAtomic() {
        Long owner = adminId();
        long before = recipeRepository.count();
        RecipeUpsertRequest good = recipe("Good", null, List.of(ingredient("a", "Apple")), List.of());
        RecipeUpsertRequest tooLong = recipe("Bad", null, List.of(ingredient("b", "x".repeat(300))), List.of());

        assertThatThrownBy(() -> recipeService.commitImport(owner, List.of(create(good), create(tooLong))))
                .isInstanceOf(RuntimeException.class);
        assertThat(recipeRepository.count()).isEqualTo(before);
    }

    @Test
    @DisplayName("replacing from an import keeps notes, favourite and photo; skipping writes nothing")
    void commitImportReplaceAndSkip() {
        Long owner = adminId();
        RecipeDetailResponse original = recipeService.create(owner, recipe("Fish v1", null,
                List.of(ingredient("fish", "Fish")), List.of(step("Fry", "fish"))));
        Long fishId = idOf(original, "fish");
        recipeService.setNotes(owner, original.id(), "Less salt");
        recipeService.setFavorite(owner, original.id(), true);
        recipeService.setImageKey(owner, original.id(), "photo.jpg");
        long before = recipeRepository.count();

        RecipeUpsertRequest incoming = new RecipeUpsertRequest("Fish v2", null, null, null, null, null, null,
                null, false, "imported notes", "Cold batter", null,
                List.of(ingredient("fish", "Cod"), ingredient("flour", "Flour")),
                List.of(step("Coat", "flour"), step("Fry", "fish")), null, null);

        ImportCommitResponse result = recipeService.commitImport(owner, List.of(
                new ImportCommitRequest.Item(incoming, ImportCommitRequest.Action.REPLACE, original.id()),
                new ImportCommitRequest.Item(recipe("Skipped", null, List.of(), List.of()),
                        ImportCommitRequest.Action.SKIP, null)));

        assertThat(result.replaced()).extracting(ImportCommitResponse.RecipeRef::id).containsExactly(original.id());
        assertThat(result.created()).isEmpty();
        assertThat(result.skipped()).isEqualTo(1);
        assertThat(recipeRepository.count()).isEqualTo(before);

        RecipeDetailResponse replaced = recipeService.get(owner, original.id());
        assertThat(replaced.title()).isEqualTo("Fish v2");
        assertThat(replaced.tips()).isEqualTo("Cold batter");
        assertThat(replaced.personalNotes()).isEqualTo("Less salt");
        assertThat(replaced.favorite()).isTrue();
        assertThat(replaced.imageKey()).isEqualTo("photo.jpg");
        assertThat(replaced.ingredients()).extracting(IngredientResponse::name).containsExactly("Cod", "Flour");
        assertThat(idOf(replaced, "fish")).isEqualTo(fishId);
    }

    private static ImportCommitRequest.Item create(RecipeUpsertRequest recipe) {
        return new ImportCommitRequest.Item(recipe, ImportCommitRequest.Action.CREATE, null);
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
                List.of(ingredient("a", "A"), ingredient("b", "B")), List.of(), null, null);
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
                owner, filters("Zz"), PageRequest.of(0, 50, quickest)).getContent());

        assertThat(titles).containsExactly("Zz quick", "Zz slow", "Zz untimed");
    }

    private static RecipeUpsertRequest timed(String title, Integer totalMinutes) {
        return new RecipeUpsertRequest(title, null, null, null, null, null,
                totalMinutes == null ? null : new RecipeUpsertRequest.TimesInput(null, null, totalMinutes),
                null, null, null, null, null, List.of(), List.of(), null, null);
    }

    private List<RecipeSummaryResponse> search(Long owner, String query) {
        return recipeService.search(owner, filters(query), PageRequest.of(0, 50)).getContent();
    }

    private static RecipeService.SearchFilters filters(String query) {
        return RecipeService.SearchFilters.of(query);
    }

    private static List<String> titles(List<RecipeSummaryResponse> results) {
        return results.stream().map(RecipeSummaryResponse::title).toList();
    }

    private static Long idOf(RecipeDetailResponse recipe, String ref) {
        return recipe.ingredients().stream().filter(i -> ref.equals(i.refKey())).findFirst().orElseThrow().id();
    }
}
