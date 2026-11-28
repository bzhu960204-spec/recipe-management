package com.kitchenledger.repository;

import java.text.Normalizer;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** How user-typed search text is compared: NFKC (full-width to half-width), lower case, trimmed. */
public final class SearchText {

    private SearchText() {
    }

    public static String normalize(String value) {
        if (value == null) {
            return "";
        }
        return Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).trim();
    }

    /** Space-separated words (any Unicode whitespace, including the ideographic space). */
    public static List<String> words(String text) {
        String normalized = normalize(text);
        if (normalized.isEmpty()) {
            return List.of();
        }
        return Arrays.stream(normalized.split("\\s+")).filter(word -> !word.isEmpty()).distinct().toList();
    }

    /** Comma-separated terms, as sent for "have" and "ignore"; full-width commas count too after NFKC. */
    public static List<String> terms(String text) {
        String normalized = normalize(text);
        if (normalized.isEmpty()) {
            return List.of();
        }
        return Arrays.stream(normalized.split("[,、]")).map(String::trim).filter(term -> !term.isEmpty())
                .distinct().toList();
    }
}
