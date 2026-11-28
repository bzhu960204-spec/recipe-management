package com.kitchenledger.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.kitchenledger.domain.Difficulty;
import com.kitchenledger.domain.NutritionSource;
import com.kitchenledger.domain.SourceType;
import com.kitchenledger.service.ingredient.IngredientParser;
import com.kitchenledger.service.ingredient.ParsedIngredient;
import com.kitchenledger.web.dto.ImportPreviewResponse;
import com.kitchenledger.web.dto.ImportPreviewResponse.Warning;
import com.kitchenledger.web.dto.Nutrition;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.error.BadRequestException;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Normalises loosely-shaped import JSON into the strict write model, collecting warnings
 * instead of failing. Nothing here touches the database: the caller previews, the user
 * corrects, and only then is the result committed.
 */
@Service
public class ImportService {

    private static final Set<String> KNOWN_RECIPE_KEYS = Set.of(
            "title", "name", "description", "summary", "source", "sourceUrl", "sourceName", "sourceType",
            "url", "imageUrl", "image", "servings", "serves", "yield", "times", "prepMinutes", "cookMinutes",
            "totalMinutes", "prepTime", "cookTime", "totalTime", "difficulty", "category",
            "ingredients", "steps", "instructions", "notes", "personalNotes", "tips", "favorite", "schemaVersion",
            "nutrition");

    private static final Set<String> KNOWN_NUTRITION_KEYS = Set.of(
            "perServing", "source", "kcal", "calories", "energyKcal", "proteinG", "protein", "fatG", "fat",
            "carbsG", "carbs", "carbohydrates", "carbohydratesG", "fiberG", "fiber", "fibre", "fibreG",
            "sodiumMg", "sodium");

    /** The first number in text such as "520 kcal" or "约 32.5g"; a leading minus is kept so it can be refused. */
    private static final Pattern NUTRIENT_NUMBER = Pattern.compile("-?\\d+(?:\\.\\d+)?");

    /** Marker written by the app's own JSON export (see frontend recipeExport.ts). */
    private static final String APP_EXPORT_FORMAT = "kitchen-ledger/recipes";

    private static final int MAX_RECIPES_PER_IMPORT = 200;

    private final IngredientParser ingredientParser;
    private final ObjectMapper objectMapper;

    public ImportService(IngredientParser ingredientParser, ObjectMapper objectMapper) {
        this.ingredientParser = ingredientParser;
        this.objectMapper = objectMapper;
    }

    public ImportPreviewResponse preview(JsonNode root) {
        List<JsonNode> recipeNodes = extractRecipeNodes(root);
        if (recipeNodes.isEmpty()) {
            throw new BadRequestException("No recipes found in the supplied JSON");
        }
        if (recipeNodes.size() > MAX_RECIPES_PER_IMPORT) {
            throw new BadRequestException("Import is limited to " + MAX_RECIPES_PER_IMPORT + " recipes at a time");
        }

        // An LLM's "notes" are source tips; in the app's own export, "notes" are the cook's personal notes.
        boolean appExport = root.isObject() && APP_EXPORT_FORMAT.equals(root.path("format").asString(null));

        List<ImportPreviewResponse.Item> items = new ArrayList<>();
        for (int index = 0; index < recipeNodes.size(); index++) {
            List<Warning> warnings = new ArrayList<>();
            RecipeUpsertRequest recipe = toRecipe(recipeNodes.get(index), appExport, warnings);
            items.add(new ImportPreviewResponse.Item(index, recipe, warnings, List.of()));
        }
        return new ImportPreviewResponse(items.size(), items);
    }

    public JsonNode readJson(String text) {
        if (text == null || text.isBlank()) {
            throw new BadRequestException("Paste some JSON first");
        }
        try {
            return objectMapper.readTree(text);
        } catch (JacksonException ex) {
            throw new BadRequestException("That is not valid JSON: " + ex.getOriginalMessage());
        }
    }

    /** The recipe objects in an import payload: an array, {"recipes": [...]}, or a single recipe. */
    List<JsonNode> extractRecipeNodes(JsonNode root) {
        List<JsonNode> nodes = new ArrayList<>();
        if (root == null || root.isNull()) {
            return nodes;
        }
        if (root.isArray()) {
            root.forEach(nodes::add);
            return nodes;
        }
        if (root.isObject() && root.has("recipes") && root.get("recipes").isArray()) {
            root.get("recipes").forEach(nodes::add);
            return nodes;
        }
        if (root.isObject()) {
            nodes.add(root);
        }
        return nodes;
    }

    private RecipeUpsertRequest toRecipe(JsonNode node, boolean appExport, List<Warning> warnings) {
        if (!node.isObject()) {
            warn(warnings, null, "Entry is not a JSON object and was skipped");
            return placeholder(node);
        }

        reportUnknownKeys(node, warnings);

        String title = text(node, "title", "name");
        if (title == null || title.isBlank()) {
            title = "Untitled recipe";
            warn(warnings, "title", "Missing title; set a placeholder");
        }

        String personalNotes = appExport ? text(node, "notes", "personalNotes") : text(node, "personalNotes");
        String tips = appExport ? text(node, "tips") : text(node, "tips", "notes");
        RecipeUpsertRequest.ServingsInput servings = readServings(node, warnings);

        return new RecipeUpsertRequest(
                title,
                text(node, "description", "summary"),
                readSource(node, warnings),
                readImageUrl(node, warnings),
                null,
                servings,
                readTimes(node, warnings),
                readDifficulty(node, warnings),
                node.path("favorite").asBoolean(false),
                personalNotes,
                tips,
                readCategory(node),
                readIngredients(node, warnings),
                readSteps(node, warnings),
                node.toString(),
                readImportedNutrition(node.get("nutrition"), servings, appExport, warnings));
    }

    private static RecipeUpsertRequest placeholder(JsonNode node) {
        return new RecipeUpsertRequest("Untitled recipe", null, null, null, null, null, null, null, null,
                null, null, null, List.of(), List.of(), node.toString(), null);
    }

    /** Imported numbers are IMPORTED, except in the app's own export, which keeps whatever it recorded. */
    private Nutrition readImportedNutrition(
            JsonNode value, RecipeUpsertRequest.ServingsInput servings, boolean appExport, List<Warning> warnings) {
        Nutrition nutrition = readNutrition(value, servings == null ? null : servings.amount(), warnings);
        if (nutrition == null) {
            return null;
        }
        NutritionSource source = NutritionSource.IMPORTED;
        if (appExport && value.path("source").isString()) {
            try {
                source = NutritionSource.valueOf(value.get("source").asString().trim().toUpperCase(Locale.ROOT));
            } catch (IllegalArgumentException ignored) {
                // An unknown label still came in with the file: IMPORTED.
            }
        }
        return nutrition.withSource(source);
    }

    /**
     * Reads a loose {@code nutrition} object: numbers, or text such as "520" / "520 kcal" / "1,200". Values
     * are per serving; with {@code "perServing": false} they are divided by {@code servings} when that is
     * known (otherwise they stay as the whole recipe, which is what a recipe without servings means anyway).
     * Unusable values are left out with a warning whose path is {@code nutrition.<key>}. Null when nothing
     * usable is left. The source is left unset for the caller.
     */
    public Nutrition readNutrition(JsonNode value, BigDecimal servings, List<Warning> warnings) {
        if (value == null || value.isNull()) {
            return null;
        }
        if (!value.isObject()) {
            warn(warnings, "nutrition", "Nutrition was not an object and was ignored");
            return null;
        }
        List<String> unknown = new ArrayList<>();
        value.propertyNames().forEach(name -> {
            if (!KNOWN_NUTRITION_KEYS.contains(name)) {
                unknown.add(name);
            }
        });
        if (!unknown.isEmpty()) {
            warn(warnings, "nutrition", "Ignored unrecognised nutrition field(s): " + String.join(", ", unknown));
        }

        BigDecimal divisor = !value.path("perServing").asBoolean(true) && servings != null
                && servings.signum() > 0 ? servings : null;
        Nutrition nutrition = new Nutrition(
                nutrient(value, "kcal", divisor, warnings, "calories", "energyKcal"),
                nutrient(value, "proteinG", divisor, warnings, "protein"),
                nutrient(value, "fatG", divisor, warnings, "fat"),
                nutrient(value, "carbsG", divisor, warnings, "carbs", "carbohydrates", "carbohydratesG"),
                nutrient(value, "fiberG", divisor, warnings, "fiber", "fibre", "fibreG"),
                nutrient(value, "sodiumMg", divisor, warnings, "sodium"),
                null);
        return nutrition.isEmpty() ? null : nutrition;
    }

    private BigDecimal nutrient(
            JsonNode holder, String key, BigDecimal divisor, List<Warning> warnings, String... aliases) {
        JsonNode value = holder.get(key);
        for (int index = 0; (value == null || value.isNull()) && index < aliases.length; index++) {
            value = holder.get(aliases[index]);
        }
        if (value == null || value.isNull() || (value.isString() && value.asString().isBlank())) {
            return null;
        }
        String path = "nutrition." + key;
        BigDecimal number = null;
        if (value.isNumber()) {
            number = value.decimalValue();
        } else if (value.isString()) {
            Matcher matcher = NUTRIENT_NUMBER.matcher(value.asString().replaceAll("(?<=\\d),(?=\\d{3}\\b)", ""));
            if (matcher.find()) {
                number = new BigDecimal(matcher.group());
            }
        }
        if (number == null) {
            warn(warnings, path, "Could not read " + path + " from '" + value.asString("") + "'; left blank");
            return null;
        }
        if (number.signum() < 0) {
            warn(warnings, path, path + " cannot be negative (" + number.toPlainString() + "); left blank");
            return null;
        }
        if (divisor != null) {
            number = number.divide(divisor, 1, RoundingMode.HALF_UP);
        }
        if (number.compareTo(new BigDecimal(Nutrition.MAX)) > 0) {
            warn(warnings, path, path + " is implausibly large (" + number.toPlainString() + "); left blank");
            return null;
        }
        return number.setScale(1, RoundingMode.HALF_UP);
    }

    private void reportUnknownKeys(JsonNode node, List<Warning> warnings) {
        List<String> unknown = new ArrayList<>();
        Iterator<String> names = node.propertyNames().iterator();
        while (names.hasNext()) {
            String name = names.next();
            if (!KNOWN_RECIPE_KEYS.contains(name)) {
                unknown.add(name);
            }
        }
        if (!unknown.isEmpty()) {
            warn(warnings, null, "Ignored unrecognised field(s): " + String.join(", ", unknown));
        }
    }

    private RecipeUpsertRequest.SourceInput readSource(JsonNode node, List<Warning> warnings) {
        JsonNode source = node.get("source");
        String url = null;
        String name = null;
        SourceType type = null;

        if (source != null && source.isObject()) {
            url = text(source, "url");
            name = text(source, "name");
            type = readSourceType(text(source, "type"), warnings);
        } else if (source != null && source.isString()) {
            String value = source.asString().trim();
            if (value.startsWith("http")) {
                url = value;
            } else {
                name = value;
            }
        }

        if (url == null) {
            url = text(node, "sourceUrl", "url");
        }
        if (name == null) {
            name = text(node, "sourceName");
        }
        if (type == null) {
            type = readSourceType(text(node, "sourceType"), warnings);
        }

        if (url != null && !isSafeHttpUrl(url)) {
            warn(warnings, "source.url", "Dropped source URL with an unsupported scheme");
            url = null;
        }
        if (name == null && url != null) {
            name = hostOf(url);
        }
        if (url == null && name == null && type == null) {
            return null;
        }
        return new RecipeUpsertRequest.SourceInput(url, name, type);
    }

    private SourceType readSourceType(String value, List<Warning> warnings) {
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return SourceType.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            warn(warnings, "source.type", "Unknown source type '" + value + "'; left blank");
            return null;
        }
    }

    private String readImageUrl(JsonNode node, List<Warning> warnings) {
        String url = text(node, "imageUrl", "image");
        if (url == null) {
            return null;
        }
        if (!isSafeHttpUrl(url)) {
            warn(warnings, "imageUrl", "Dropped image URL with an unsupported scheme");
            return null;
        }
        return url;
    }

    private RecipeUpsertRequest.ServingsInput readServings(JsonNode node, List<Warning> warnings) {
        JsonNode servings = node.has("servings") ? node.get("servings") : node.get("serves");
        if (servings == null || servings.isNull()) {
            return null;
        }

        if (servings.isObject()) {
            BigDecimal amount = decimal(servings.get("amount"));
            String unit = text(servings, "unit");
            if (amount == null) {
                warn(warnings, "servings", "Servings amount was not a number; left blank");
            }
            return amount == null && unit == null ? null : new RecipeUpsertRequest.ServingsInput(amount, unit);
        }
        if (servings.isNumber()) {
            return new RecipeUpsertRequest.ServingsInput(servings.decimalValue(), "servings");
        }
        if (servings.isString()) {
            BigDecimal[] range = ingredientParser.parseQuantityRange(servings.asString());
            if (range[0] == null) {
                warn(warnings, "servings", "Could not read servings from '" + servings.asString() + "'");
                return null;
            }
            return new RecipeUpsertRequest.ServingsInput(range[0], "servings");
        }
        return null;
    }

    private RecipeUpsertRequest.TimesInput readTimes(JsonNode node, List<Warning> warnings) {
        JsonNode times = node.get("times");
        JsonNode holder = times != null && times.isObject() ? times : node;

        Integer prep = minutes(holder, warnings, "prepMinutes", "prepTime");
        Integer cook = minutes(holder, warnings, "cookMinutes", "cookTime");
        Integer total = minutes(holder, warnings, "totalMinutes", "totalTime");

        if (prep == null && cook == null && total == null) {
            return null;
        }
        // Derive here as well as on save, so the preview shows the user the value that will be stored.
        if (total == null && (prep != null || cook != null)) {
            total = (prep == null ? 0 : prep) + (cook == null ? 0 : cook);
        }
        return new RecipeUpsertRequest.TimesInput(prep, cook, total);
    }

    private Integer minutes(JsonNode node, List<Warning> warnings, String... keys) {
        for (String key : keys) {
            JsonNode value = node.get(key);
            if (value == null || value.isNull()) {
                continue;
            }
            if (value.isNumber()) {
                return value.asInt();
            }
            if (value.isString()) {
                BigDecimal[] range = ingredientParser.parseQuantityRange(value.asString());
                if (range[0] != null) {
                    return range[0].intValue();
                }
                warn(warnings, "times." + keys[0], "Could not read a duration from '" + value.asString() + "'");
            }
        }
        return null;
    }

    private Difficulty readDifficulty(JsonNode node, List<Warning> warnings) {
        String value = text(node, "difficulty");
        if (value == null) {
            return null;
        }
        try {
            return Difficulty.valueOf(value.trim().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            warn(warnings, "difficulty", "Unknown difficulty '" + value + "'; left blank");
            return null;
        }
    }

    private String readCategory(JsonNode node) {
        JsonNode category = node.get("category");
        if (category == null || category.isNull() || !category.isString()) {
            return null;
        }
        String value = category.asString().trim();
        return value.isEmpty() ? null : value;
    }

    private List<RecipeUpsertRequest.IngredientInput> readIngredients(JsonNode node, List<Warning> warnings) {
        JsonNode ingredients = node.get("ingredients");
        if (ingredients == null || !ingredients.isArray() || ingredients.isEmpty()) {
            warn(warnings, "ingredients", "No ingredients found");
            return List.of();
        }

        List<RecipeUpsertRequest.IngredientInput> result = new ArrayList<>();
        int position = 0;
        for (JsonNode entry : ingredients) {
            position++;
            if (entry.isString()) {
                result.add(fromParsed(ingredientParser.parse(entry.asString()), null, null));
                continue;
            }
            if (!entry.isObject()) {
                warn(warnings, null, "Ingredient " + position + " was not text or an object and was skipped");
                continue;
            }

            String name = text(entry, "name", "ingredient", "item");
            String raw = text(entry, "rawText", "raw", "text");
            String section = text(entry, "section", "group", "heading");

            if (name == null && raw != null) {
                ParsedIngredient parsed = ingredientParser.parse(raw);
                warn(warnings, "ingredients[" + result.size() + "].name",
                        "Ingredient " + position + " had no name; parsed it from the raw text");
                result.add(fromParsed(parsed, text(entry, "ref", "id"), section));
                continue;
            }
            if (name == null) {
                warn(warnings, null, "Ingredient " + position + " had no usable name and was skipped");
                continue;
            }

            BigDecimal[] range = readQuantity(entry, position, "ingredients[" + result.size() + "].quantity", warnings);
            result.add(new RecipeUpsertRequest.IngredientInput(
                    text(entry, "ref", "id"),
                    section,
                    range[0],
                    range[1] != null ? range[1] : decimal(entry.get("quantityMax")),
                    text(entry, "unit"),
                    name,
                    text(entry, "note", "preparation"),
                    raw,
                    entry.has("scalable") ? entry.get("scalable").asBoolean(true) : null,
                    entry.path("optional").asBoolean(false)));
        }
        return result;
    }

    private BigDecimal[] readQuantity(JsonNode entry, int position, String path, List<Warning> warnings) {
        JsonNode quantity = entry.has("quantity") ? entry.get("quantity") : entry.get("amount");
        if (quantity == null || quantity.isNull()) {
            return new BigDecimal[2];
        }
        if (quantity.isNumber()) {
            return new BigDecimal[] {quantity.decimalValue(), null};
        }
        if (quantity.isString()) {
            BigDecimal[] range = ingredientParser.parseQuantityRange(quantity.asString());
            if (range[0] == null) {
                warn(warnings, path, "Ingredient " + position + ": could not read quantity '" + quantity.asString() + "'");
            }
            return range;
        }
        return new BigDecimal[2];
    }

    private RecipeUpsertRequest.IngredientInput fromParsed(ParsedIngredient parsed, String ref, String section) {
        return new RecipeUpsertRequest.IngredientInput(
                ref,
                section,
                parsed.quantityMin(),
                parsed.quantityMax(),
                parsed.unit(),
                parsed.name(),
                parsed.note(),
                parsed.rawText(),
                parsed.scalable(),
                parsed.optional());
    }

    private List<RecipeUpsertRequest.StepInput> readSteps(JsonNode node, List<Warning> warnings) {
        JsonNode steps = node.has("steps") ? node.get("steps") : node.get("instructions");
        if (steps == null || !steps.isArray() || steps.isEmpty()) {
            warn(warnings, "steps", "No steps found");
            return List.of();
        }

        List<RecipeUpsertRequest.StepInput> result = new ArrayList<>();
        int position = 0;
        for (JsonNode entry : steps) {
            position++;
            if (entry.isString()) {
                if (entry.asString().isBlank()) {
                    continue;
                }
                result.add(new RecipeUpsertRequest.StepInput(
                        null, null, entry.asString().trim(), null, null, null, null, List.of()));
                continue;
            }
            if (!entry.isObject()) {
                warn(warnings, null, "Step " + position + " was not text or an object and was skipped");
                continue;
            }

            String instruction = text(entry, "text", "instruction", "body", "description");
            if (instruction == null || instruction.isBlank()) {
                warn(warnings, null, "Step " + position + " had no text and was skipped");
                continue;
            }

            result.add(new RecipeUpsertRequest.StepInput(
                    text(entry, "section", "phase"),
                    text(entry, "title"),
                    instruction,
                    readDurationSeconds(entry),
                    readTemperature(entry),
                    readVideoSeconds(entry, position, "steps[" + result.size() + "].videoSeconds", warnings),
                    text(entry, "imageUrl"),
                    readUses(entry)));
        }
        return result;
    }

    /** {@code videoSeconds} as a number, or {@code videoTimestamp} as "2:15" / "1:02:03". */
    private Integer readVideoSeconds(JsonNode entry, int position, String path, List<Warning> warnings) {
        JsonNode seconds = entry.get("videoSeconds");
        if (seconds != null && seconds.isNumber() && seconds.asInt() >= 0) {
            return seconds.asInt();
        }
        JsonNode timestamp = entry.has("videoTimestamp") ? entry.get("videoTimestamp") : seconds;
        if (timestamp == null || timestamp.isNull()
                || (timestamp.isString() && timestamp.asString().isBlank())) {
            return null;
        }
        Integer parsed = timestamp.isString() ? parseTimestamp(timestamp.asString()) : null;
        if (parsed == null) {
            warn(warnings, path, "Step " + position + ": could not read video time '" + timestamp.asString() + "'");
        }
        return parsed;
    }

    /** "135", "2:15" or "1:02:03" to seconds; null when it is none of those. */
    static Integer parseTimestamp(String value) {
        String trimmed = value.trim();
        if (!trimmed.matches("\\d+(:\\d{1,2}){0,2}")) {
            return null;
        }
        String[] parts = trimmed.split(":");
        int total = 0;
        for (int index = 0; index < parts.length; index++) {
            int part = Integer.parseInt(parts[index]);
            if (index > 0 && part >= 60) {
                return null;
            }
            total = total * 60 + part;
        }
        return total;
    }

    private Integer readDurationSeconds(JsonNode entry) {
        JsonNode seconds = entry.get("durationSeconds");
        if (seconds != null && seconds.isNumber()) {
            return seconds.asInt();
        }
        JsonNode minutes = entry.get("minutes");
        if (minutes != null && minutes.isNumber()) {
            return minutes.asInt() * 60;
        }
        return null;
    }

    private BigDecimal readTemperature(JsonNode entry) {
        JsonNode temperature = entry.get("temperature");
        if (temperature == null || temperature.isNull()) {
            return decimal(entry.get("temperatureC"));
        }
        if (temperature.isNumber()) {
            return temperature.decimalValue();
        }
        if (temperature.isObject()) {
            BigDecimal value = decimal(temperature.get("value"));
            String unit = text(temperature, "unit");
            if (value != null && unit != null && unit.trim().equalsIgnoreCase("F")) {
                return value.subtract(new BigDecimal("32"))
                        .multiply(new BigDecimal("5"))
                        .divide(new BigDecimal("9"), 2, java.math.RoundingMode.HALF_UP);
            }
            return value;
        }
        return null;
    }

    private List<String> readUses(JsonNode entry) {
        JsonNode uses = entry.has("uses") ? entry.get("uses") : entry.get("ingredientRefs");
        if (uses == null || !uses.isArray()) {
            return List.of();
        }
        List<String> refs = new ArrayList<>();
        for (JsonNode use : uses) {
            if (use.isString() && !use.asString().isBlank()) {
                refs.add(use.asString().trim());
            }
        }
        return refs;
    }

    private boolean isSafeHttpUrl(String value) {
        try {
            String scheme = URI.create(value.trim()).getScheme();
            return scheme != null && (scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"));
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private String hostOf(String url) {
        try {
            String host = URI.create(url).getHost();
            return host == null ? null : host.replaceFirst("^www\\.", "");
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static void warn(List<Warning> warnings, String path, String message) {
        warnings.add(new Warning(message, path));
    }

    private static BigDecimal decimal(JsonNode node) {
        return node != null && node.isNumber() ? node.decimalValue() : null;
    }

    private static String text(JsonNode node, String... keys) {
        for (String key : keys) {
            JsonNode value = node.get(key);
            if (value != null && value.isString() && !value.asString().isBlank()) {
                return value.asString().trim();
            }
        }
        return null;
    }
}
