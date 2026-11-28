package com.kitchenledger.service.llm;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Pulls the JSON document out of whatever an LLM returned, by the same rules as the frontend's
 * {@code extractJson} (lib/jsonClean.ts): code fences, a sentence before and after, a BOM or
 * full-width spaces. Also drops a reasoning model's {@code <think>} block. The JSON is never rewritten.
 */
public final class JsonExtractor {

    private static final Pattern THINK = Pattern.compile("(?s)<think>.*?</think>");
    private static final Pattern FENCE = Pattern.compile("```[a-zA-Z]*[ \\t]*\\r?\\n?");

    private JsonExtractor() {
    }

    public static Optional<String> extract(String text) {
        if (text == null) {
            return Optional.empty();
        }
        String normalised = THINK.matcher(text.replaceFirst("^\uFEFF", "").replace('\u3000', ' ')).replaceAll("");
        String unfenced = FENCE.matcher(normalised).replaceAll("");

        int start = firstBracket(unfenced);
        if (start == -1) {
            return Optional.empty();
        }
        int end = matchingClose(unfenced, start);
        return end == -1 ? Optional.empty() : Optional.of(unfenced.substring(start, end + 1));
    }

    private static int firstBracket(String text) {
        for (int index = 0; index < text.length(); index++) {
            char c = text.charAt(index);
            if (c == '{' || c == '[') {
                return index;
            }
        }
        return -1;
    }

    /** Index of the bracket closing the one at {@code start}, skipping brackets inside strings; -1 if unbalanced. */
    private static int matchingClose(String text, int start) {
        Deque<Character> stack = new ArrayDeque<>();
        boolean inString = false;
        for (int index = start; index < text.length(); index++) {
            char c = text.charAt(index);
            if (inString) {
                if (c == '\\') {
                    index++;
                } else if (c == '"') {
                    inString = false;
                }
                continue;
            }
            if (c == '"') {
                inString = true;
            } else if (c == '{') {
                stack.push('}');
            } else if (c == '[') {
                stack.push(']');
            } else if (c == '}' || c == ']') {
                if (stack.isEmpty() || stack.pop() != c) {
                    return -1;
                }
                if (stack.isEmpty()) {
                    return index;
                }
            }
        }
        return -1;
    }
}
