package com.kitchenledger.service.ingredient;

import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Maps the many ways a unit gets written onto a single canonical token.
 * The canonical value is what a future shopping list will aggregate on.
 */
public final class UnitNormalizer {

    private static final Map<String, String> ALIASES = Map.ofEntries(
            Map.entry("g", "g"), Map.entry("gr", "g"), Map.entry("gram", "g"), Map.entry("grams", "g"),
            Map.entry("kg", "kg"), Map.entry("kilogram", "kg"), Map.entry("kilograms", "kg"),
            Map.entry("mg", "mg"), Map.entry("milligram", "mg"), Map.entry("milligrams", "mg"),
            Map.entry("ml", "ml"), Map.entry("milliliter", "ml"), Map.entry("milliliters", "ml"),
            Map.entry("millilitre", "ml"), Map.entry("millilitres", "ml"),
            Map.entry("l", "l"), Map.entry("liter", "l"), Map.entry("liters", "l"),
            Map.entry("litre", "l"), Map.entry("litres", "l"),
            Map.entry("tsp", "tsp"), Map.entry("tsps", "tsp"), Map.entry("teaspoon", "tsp"),
            Map.entry("teaspoons", "tsp"),
            Map.entry("tbsp", "tbsp"), Map.entry("tbsps", "tbsp"), Map.entry("tbs", "tbsp"),
            Map.entry("tablespoon", "tbsp"), Map.entry("tablespoons", "tbsp"),
            Map.entry("cup", "cup"), Map.entry("cups", "cup"),
            Map.entry("oz", "oz"), Map.entry("ounce", "oz"), Map.entry("ounces", "oz"),
            Map.entry("floz", "fl oz"), Map.entry("fl-oz", "fl oz"), Map.entry("fluidounce", "fl oz"),
            Map.entry("lb", "lb"), Map.entry("lbs", "lb"), Map.entry("pound", "lb"), Map.entry("pounds", "lb"),
            Map.entry("pint", "pint"), Map.entry("pints", "pint"),
            Map.entry("quart", "quart"), Map.entry("quarts", "quart"),
            Map.entry("gallon", "gallon"), Map.entry("gallons", "gallon"),
            Map.entry("clove", "clove"), Map.entry("cloves", "clove"),
            Map.entry("pinch", "pinch"), Map.entry("pinches", "pinch"),
            Map.entry("dash", "dash"), Map.entry("dashes", "dash"),
            Map.entry("slice", "slice"), Map.entry("slices", "slice"),
            Map.entry("piece", "piece"), Map.entry("pieces", "piece"),
            Map.entry("bunch", "bunch"), Map.entry("bunches", "bunch"),
            Map.entry("sprig", "sprig"), Map.entry("sprigs", "sprig"),
            Map.entry("stick", "stick"), Map.entry("sticks", "stick"),
            Map.entry("can", "can"), Map.entry("cans", "can"),
            Map.entry("package", "package"), Map.entry("packages", "package"), Map.entry("pkg", "package"),
            Map.entry("head", "head"), Map.entry("heads", "head"),
            Map.entry("stalk", "stalk"), Map.entry("stalks", "stalk"),
            Map.entry("handful", "handful"), Map.entry("handfuls", "handful"));

    /**
     * Chinese units as an LLM keeps them from the source ("大勺", "克"). Metric and spoon measures map onto
     * the same tokens as their English equivalents so a shopping list can add them up; the bare "勺"/"匙"
     * is ambiguous (could be either spoon), so it stays its own token, as do counting words.
     */
    private static final Map<String, String> CJK_ALIASES = Map.ofEntries(
            Map.entry("克", "g"), Map.entry("公克", "g"), Map.entry("千克", "kg"), Map.entry("公斤", "kg"),
            Map.entry("毫克", "mg"), Map.entry("毫升", "ml"), Map.entry("升", "l"), Map.entry("公升", "l"),
            Map.entry("大勺", "tbsp"), Map.entry("大匙", "tbsp"), Map.entry("汤匙", "tbsp"), Map.entry("汤勺", "tbsp"),
            Map.entry("小勺", "tsp"), Map.entry("小匙", "tsp"), Map.entry("茶匙", "tsp"),
            Map.entry("杯", "cup"),
            Map.entry("勺", "勺"), Map.entry("匙", "勺"), Map.entry("斤", "斤"), Map.entry("两", "两"),
            Map.entry("个", "个"), Map.entry("只", "只"), Map.entry("根", "根"), Map.entry("条", "条"),
            Map.entry("片", "片"), Map.entry("瓣", "瓣"), Map.entry("颗", "颗"), Map.entry("粒", "粒"),
            Map.entry("把", "把"), Map.entry("块", "块"), Map.entry("包", "包"), Map.entry("袋", "袋"),
            Map.entry("罐", "罐"), Map.entry("盒", "盒"), Map.entry("瓶", "瓶"), Map.entry("碗", "碗"),
            Map.entry("头", "头"), Map.entry("棵", "棵"), Map.entry("串", "串"), Map.entry("段", "段"),
            Map.entry("撮", "撮"), Map.entry("滴", "滴"));

    /** Longest first, so "大勺" wins over "勺" and "千克" over "克". */
    private static final List<String> CJK_UNITS_LONGEST_FIRST = CJK_ALIASES.keySet().stream()
            .sorted(Comparator.comparingInt(String::length).reversed().thenComparing(Comparator.naturalOrder()))
            .toList();

    /** Multi-word units are matched before single tokens so "fl oz" never parses as "fl". */
    private static final Set<String> MULTI_WORD_PREFIXES = Set.of("fl oz", "fluid ounce", "fluid ounces");

    private UnitNormalizer() {
    }

    public static Optional<String> canonical(String rawUnit) {
        if (rawUnit == null || rawUnit.isBlank()) {
            return Optional.empty();
        }
        String key = rawUnit.toLowerCase(Locale.ROOT).replace(".", "").replace(" ", "").trim();
        String canonical = ALIASES.get(key);
        return Optional.ofNullable(canonical != null ? canonical : CJK_ALIASES.get(key));
    }

    /** A Chinese unit glued to the front of the text ("大勺生抽" → "大勺"), if any. */
    public static Optional<String> matchCjkUnitPrefix(String text) {
        return CJK_UNITS_LONGEST_FIRST.stream().filter(text::startsWith).findFirst();
    }

    public static boolean isKnownUnit(String token) {
        return canonical(token).isPresent();
    }

    public static Optional<String> matchMultiWordPrefix(String lowerText) {
        return MULTI_WORD_PREFIXES.stream()
                .filter(prefix -> lowerText.startsWith(prefix + " "))
                .findFirst();
    }
}
