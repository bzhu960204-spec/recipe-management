package com.kitchenledger.service;

import com.kitchenledger.repository.RecipeRepository.IngredientName;
import com.kitchenledger.repository.SearchText;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * "What can I make with eggs, tomato and scallions?" Scores recipes in memory, which is fine for a
 * personal library of a few thousand recipes; a larger dataset would need this pushed into SQL.
 *
 * <p>A term matches an ingredient when the ingredient's name contains it ("egg" matches "free-range
 * egg"). Optional ingredients and pantry staples ({@code ignore}, matched the same way) never count as
 * missing.
 */
final class IngredientMatcher {

    static final int MAX_MISSING_NAMES = 5;

    private IngredientMatcher() {
    }

    record Match(Long recipeId, int matchedCount, int missingCount, List<String> missing) {
    }

    /** Recipes matching at least one term, best first: most terms matched, then fewest missing. */
    static List<Match> rank(
            Collection<Long> recipeIds, List<IngredientName> ingredients, List<String> have, List<String> ignore,
            Comparator<Long> tieBreak) {
        Map<Long, List<IngredientName>> byRecipe = new HashMap<>();
        for (IngredientName ingredient : ingredients) {
            byRecipe.computeIfAbsent(ingredient.getRecipeId(), id -> new ArrayList<>()).add(ingredient);
        }

        List<Match> matches = new ArrayList<>();
        for (Long recipeId : recipeIds) {
            Match match = score(recipeId, byRecipe.getOrDefault(recipeId, List.of()), have, ignore);
            if (match.matchedCount() > 0) {
                matches.add(match);
            }
        }
        matches.sort(Comparator.comparingInt(Match::matchedCount).reversed()
                .thenComparingInt(Match::missingCount)
                .thenComparing(Match::recipeId, tieBreak));
        return matches;
    }

    static Match score(Long recipeId, List<IngredientName> ingredients, List<String> have, List<String> ignore) {
        Set<String> matchedTerms = new LinkedHashSet<>();
        List<String> missing = new ArrayList<>();
        for (IngredientName ingredient : ingredients) {
            String name = SearchText.normalize(ingredient.getName());
            boolean covered = false;
            for (String term : have) {
                if (name.contains(term)) {
                    matchedTerms.add(term);
                    covered = true;
                }
            }
            if (covered || ingredient.isOptional() || ignore.stream().anyMatch(name::contains)) {
                continue;
            }
            if (!missing.contains(ingredient.getName())) {
                missing.add(ingredient.getName());
            }
        }
        return new Match(recipeId, matchedTerms.size(), missing.size(),
                List.copyOf(missing.subList(0, Math.min(MAX_MISSING_NAMES, missing.size()))));
    }
}
