package com.kitchenledger.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.domain.NutritionSource;
import com.kitchenledger.service.llm.LlmSettingsService;
import com.kitchenledger.web.dto.ImportCommitRequest;
import com.kitchenledger.web.dto.Nutrition;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest.IngredientInput;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import com.kitchenledger.web.error.UnreadableReplyException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.io.IOException;
import java.io.OutputStream;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Estimating and saving nutrition, against a stand-in OpenAI-compatible server on a random local port. */
class NutritionEstimateIntegrationTest extends IntegrationTestSupport {

    @Autowired
    private NutritionEstimateService estimates;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private LlmSettingsService llmSettings;

    @Autowired
    private ObjectMapper objectMapper;

    private HttpServer server;
    private final List<JsonNode> received = new CopyOnWriteArrayList<>();
    private volatile String answer;

    @BeforeEach
    void startFakeService() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            received.add(objectMapper.readTree(exchange.getRequestBody()));
            byte[] bytes = objectMapper.writeValueAsString(Map.of(
                    "model", "fake-nutritionist",
                    "choices", List.of(Map.of("message", Map.of("role", "assistant", "content", answer)))))
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            try (OutputStream out = exchange.getResponseBody()) {
                exchange.sendResponseHeaders(200, bytes.length);
                out.write(bytes);
            }
        });
        server.start();
        llmSettings.save(new LlmSettingsService.Update(
                "http://127.0.0.1:" + server.getAddress().getPort() + "/v1",
                "model-" + System.nanoTime(), 30, false, null, false));
    }

    @AfterEach
    void stopFakeService() {
        server.stop(0);
        llmSettings.save(new LlmSettingsService.Update(null, null, null, false, null, true));
    }

    private RecipeDetailResponse create(String title, BigDecimal serves, List<IngredientInput> ingredients,
            Nutrition nutrition) {
        return recipeService.create(adminId(), request(title, serves, ingredients, nutrition));
    }

    private static RecipeUpsertRequest request(String title, BigDecimal serves, List<IngredientInput> ingredients,
            Nutrition nutrition) {
        return new RecipeUpsertRequest(title, null, null, null, null,
                serves == null ? null : new RecipeUpsertRequest.ServingsInput(serves, "servings"), null,
                null, null, null, null, null, ingredients, List.of(), null, nutrition);
    }

    private static IngredientInput ingredient(String quantity, String unit, String name, String note) {
        return new IngredientInput(null, null, quantity == null ? null : new BigDecimal(quantity), null, unit, name,
                note, null, null, false);
    }

    private static Nutrition kcal(String kcal, NutritionSource source) {
        return new Nutrition(new BigDecimal(kcal), null, null, null, null, null, source);
    }

    @Test
    @DisplayName("sends title, servings and ingredients; returns an unsaved ESTIMATED preview that saves as ESTIMATED")
    void estimatesAndSaves() {
        RecipeDetailResponse recipe = create("Fish fingers", new BigDecimal("4"), List.of(
                ingredient("500", "g", "cod", "cut into fingers"),
                ingredient(null, null, "salt", null)), null);
        answer = "Sure!\n```json\n{\"nutrition\": {\"perServing\": true, \"kcal\": 330, \"proteinG\": 24.04,"
                + " \"fatG\": 17, \"carbsG\": 20, \"sodiumMg\": 650}}\n```";

        NutritionEstimateService.Estimate estimate = estimates.estimate(adminId(), recipe.id());

        assertThat(estimate.model()).isEqualTo("fake-nutritionist");
        assertThat(estimate.nutrition().kcal()).isEqualByComparingTo("330");
        assertThat(estimate.nutrition().proteinG()).isEqualByComparingTo("24.0");
        assertThat(estimate.nutrition().fiberG()).isNull();
        assertThat(estimate.nutrition().source()).isEqualTo(NutritionSource.ESTIMATED);
        assertThat(recipeService.get(adminId(), recipe.id()).nutrition()).isNull();

        JsonNode request = received.get(0);
        assertThat(request.path("messages").get(0).path("content").asText())
                .isEqualTo(NutritionEstimateService.PROMPT);
        assertThat(request.path("messages").get(1).path("content").asText())
                .contains("Recipe: Fish fingers", "Serves: 4 servings", "- 500 g cod (cut into fingers)",
                        "- salt (amount not stated)");

        RecipeDetailResponse saved = recipeService.setNutrition(adminId(), recipe.id(), estimate.nutrition());
        assertThat(saved.nutrition().source()).isEqualTo(NutritionSource.ESTIMATED);
        assertThat(saved.nutrition().sodiumMg()).isEqualByComparingTo("650");
    }

    @Test
    @DisplayName("without servings the whole-recipe answer is kept as is")
    void wholeRecipeWithoutServings() {
        RecipeDetailResponse recipe = create("Stew", null, List.of(ingredient("1", "kg", "beef", null)), null);
        answer = "{\"perServing\": false, \"kcal\": 2400}";

        NutritionEstimateService.Estimate estimate = estimates.estimate(adminId(), recipe.id());

        assertThat(estimate.nutrition().kcal()).isEqualByComparingTo("2400");
        assertThat(received.get(0).path("messages").get(1).path("content").asText()).contains("not stated");
    }

    @Test
    @DisplayName("no LLM is a 404, no ingredients a 400, an answer without numbers a 422")
    void refusals() {
        RecipeDetailResponse empty = create("Nothing yet", null, List.of(), null);
        assertThatThrownBy(() -> estimates.estimate(adminId(), empty.id())).isInstanceOf(BadRequestException.class);

        RecipeDetailResponse recipe = create("Toast", null, List.of(ingredient("2", null, "bread", null)), null);
        answer = "{\"nutrition\": {\"kcal\": \"unknown\"}}";
        assertThatThrownBy(() -> estimates.estimate(adminId(), recipe.id()))
                .isInstanceOfSatisfying(UnreadableReplyException.class,
                        ex -> assertThat(ex.getReply()).contains("unknown"));

        llmSettings.save(new LlmSettingsService.Update(null, null, null, false, null, true));
        assertThatThrownBy(() -> estimates.estimate(adminId(), recipe.id())).isInstanceOf(NotFoundException.class);
        assertThat(received).hasSize(1);
    }

    @Test
    @DisplayName("an editor save keeps the source of unchanged numbers, marks changed ones MANUAL and clears empty ones")
    void editorSourceRules() {
        Long owner = adminId();
        List<IngredientInput> ingredients = List.of(ingredient("1", null, "egg", null));
        RecipeDetailResponse recipe = create("Egg", null, ingredients, kcal("90", NutritionSource.ESTIMATED));
        assertThat(recipe.nutrition().source()).isEqualTo(NutritionSource.ESTIMATED);

        RecipeDetailResponse unchanged = recipeService.update(owner, recipe.id(),
                request("Egg, boiled", null, ingredients, kcal("90.0", null)));
        assertThat(unchanged.nutrition().source()).isEqualTo(NutritionSource.ESTIMATED);

        RecipeDetailResponse edited = recipeService.update(owner, recipe.id(),
                request("Egg, boiled", null, ingredients, kcal("78", null)));
        assertThat(edited.nutrition().source()).isEqualTo(NutritionSource.MANUAL);
        assertThat(edited.nutrition().kcal()).isEqualByComparingTo("78");

        RecipeDetailResponse cleared = recipeService.update(owner, recipe.id(),
                request("Egg, boiled", null, ingredients, new Nutrition(null, null, null, null, null, null, null)));
        assertThat(cleared.nutrition()).isNull();
    }

    @Test
    @DisplayName("an import keeps IMPORTED nutrition, also when it overwrites a recipe")
    void importKeepsImportedSource() {
        Long owner = adminId();
        List<IngredientInput> ingredients = List.of(ingredient("100", "g", "rice", null));
        RecipeDetailResponse original = create("Rice", null, ingredients, kcal("130", NutritionSource.MANUAL));

        recipeService.commitImport(owner, List.of(new ImportCommitRequest.Item(
                request("Rice", null, ingredients, kcal("130", NutritionSource.IMPORTED)),
                ImportCommitRequest.Action.REPLACE, original.id())));

        assertThat(recipeService.get(owner, original.id()).nutrition().source()).isEqualTo(NutritionSource.IMPORTED);
    }
}
