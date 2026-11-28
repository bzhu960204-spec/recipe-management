package com.kitchenledger.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kitchenledger.domain.NutritionSource;
import com.kitchenledger.service.llm.JsonExtractor;
import com.kitchenledger.service.llm.LlmClient;
import com.kitchenledger.service.llm.LlmSettingsService;
import com.kitchenledger.web.dto.ImportPreviewResponse;
import com.kitchenledger.web.dto.IngredientResponse;
import com.kitchenledger.web.dto.Nutrition;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import com.kitchenledger.web.error.UnreadableReplyException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * "Estimate nutrition" for a saved recipe (docs/improvement/designs/nutrition.md §4): title, servings and
 * ingredients go to the built-in LLM, and the answer comes back as a preview. Nothing is saved here; the
 * cook decides. Not transactional, because the model call can take a while.
 */
@Service
public class NutritionEstimateService {

    private static final int MAX_REPLY_CHARS = 2_000;

    static final String PROMPT = """
            You estimate the nutrition of a home-cooked recipe from its ingredient list.

            Answer with only this JSON object, no commentary and no ``` fences:
            {"nutrition": {"perServing": true, "kcal": number, "proteinG": number, "fatG": number,
                           "carbsG": number, "fiberG": number, "sodiumMg": number}}

            - Values are for ONE serving when the recipe states how many it serves. When it does not,
              give values for the whole recipe and set "perServing": false.
            - Protein, fat, carbohydrate and fibre are grams; sodium is milligrams; energy is kcal.
            - Where an amount is missing ("to taste", "适量"), assume a typical home-cooking amount.
              For deep-frying oil, count only what the food absorbs, not the whole pot.
            - Leave out fiberG or sodiumMg if you cannot make a reasonable estimate. Round to whole numbers.
            - Ingredient names may be in any language; read them as they are.
            """;

    private final LlmSettingsService llmSettings;
    private final LlmClient llmClient;
    private final RecipeService recipeService;
    private final ImportService importService;
    private final ObjectMapper objectMapper;

    public NutritionEstimateService(
            LlmSettingsService llmSettings,
            LlmClient llmClient,
            RecipeService recipeService,
            ImportService importService,
            ObjectMapper objectMapper) {
        this.llmSettings = llmSettings;
        this.llmClient = llmClient;
        this.recipeService = recipeService;
        this.importService = importService;
        this.objectMapper = objectMapper;
    }

    /** {@code nutrition.source} is ESTIMATED; the page sends it back unchanged when the cook saves it. */
    public record Estimate(Nutrition nutrition, String model, long elapsedMs) {
    }

    public Estimate estimate(Long ownerId, Long recipeId) {
        LlmSettingsService.Config config = llmSettings.configured().orElseThrow(() -> new NotFoundException(
                "No LLM is set up. An admin can add one under Settings → LLM."));
        RecipeDetailResponse recipe = recipeService.get(ownerId, recipeId);
        if (recipe.ingredients().isEmpty()) {
            throw new BadRequestException("Add the ingredients first; the estimate is based on them");
        }

        LlmClient.Reply reply = llmClient.chat(config, PROMPT, describe(recipe), null);

        String snippet = reply.content().length() > MAX_REPLY_CHARS
                ? reply.content().substring(0, MAX_REPLY_CHARS)
                : reply.content();
        String json = JsonExtractor.extract(reply.content()).orElseThrow(() -> new UnreadableReplyException(
                "The model's answer did not contain any JSON.", snippet));
        JsonNode root;
        try {
            root = objectMapper.readTree(json);
        } catch (JsonProcessingException ex) {
            throw new UnreadableReplyException(
                    "The model's answer is not valid JSON: " + ex.getOriginalMessage(), snippet);
        }
        JsonNode values = root.has("nutrition") ? root.get("nutrition") : root;
        List<ImportPreviewResponse.Warning> ignored = new ArrayList<>();
        Nutrition nutrition = importService.readNutrition(values, recipe.baseServings(), ignored);
        if (nutrition == null) {
            throw new UnreadableReplyException("The model's answer had no usable nutrition values.", snippet);
        }
        return new Estimate(nutrition.withSource(NutritionSource.ESTIMATED), reply.model(), reply.elapsedMs());
    }

    /** The user message: just what the estimate depends on. */
    static String describe(RecipeDetailResponse recipe) {
        StringBuilder text = new StringBuilder("Recipe: ").append(recipe.title()).append('\n');
        BigDecimal servings = recipe.baseServings();
        if (servings != null && servings.signum() > 0) {
            text.append("Serves: ").append(servings.stripTrailingZeros().toPlainString());
            if (recipe.servingUnit() != null) {
                text.append(' ').append(recipe.servingUnit());
            }
            text.append('\n');
        } else {
            text.append("Serves: not stated (estimate the whole recipe)\n");
        }
        text.append("Ingredients:\n");
        for (IngredientResponse ingredient : recipe.ingredients()) {
            text.append("- ").append(line(ingredient)).append('\n');
        }
        return text.toString();
    }

    private static String line(IngredientResponse ingredient) {
        StringBuilder line = new StringBuilder();
        if (ingredient.quantityMin() != null) {
            line.append(ingredient.quantityMin().stripTrailingZeros().toPlainString());
            if (ingredient.quantityMax() != null) {
                line.append('-').append(ingredient.quantityMax().stripTrailingZeros().toPlainString());
            }
            line.append(' ');
            if (ingredient.unit() != null) {
                line.append(ingredient.unit()).append(' ');
            }
        }
        line.append(ingredient.name());
        List<String> notes = new ArrayList<>();
        if (ingredient.quantityMin() == null) {
            notes.add("amount not stated");
        }
        if (ingredient.note() != null) {
            notes.add(ingredient.note());
        }
        if (ingredient.optional()) {
            notes.add("optional");
        }
        if (!notes.isEmpty()) {
            line.append(" (").append(String.join("; ", notes)).append(')');
        }
        return line.toString();
    }
}
