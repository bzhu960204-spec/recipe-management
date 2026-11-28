package com.kitchenledger.repository;

import com.kitchenledger.domain.Category;
import com.kitchenledger.domain.CookLog;
import com.kitchenledger.domain.Difficulty;
import com.kitchenledger.domain.Recipe;
import com.kitchenledger.domain.RecipeIngredient;
import com.kitchenledger.domain.RecipeStep;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Expression;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import org.springframework.data.jpa.domain.Specification;

import java.util.Collection;
import java.util.List;

public final class RecipeSpecifications {

    private static final char LIKE_ESCAPE = '\\';

    private RecipeSpecifications() {
    }

    public static Specification<Recipe> ownedBy(Long ownerId) {
        return (root, query, cb) -> cb.equal(root.get("owner").get("id"), ownerId);
    }

    /**
     * Every whitespace-separated word must appear somewhere: in the title, description, source name,
     * personal notes, or any ingredient name or step text. Uses EXISTS rather than joins so a recipe
     * never appears twice in the result page. Words are NFKC-normalised (full-width to half-width);
     * stored text is not, which is an accepted gap.
     */
    public static Specification<Recipe> matchesText(String text) {
        List<String> words = SearchText.words(text);
        if (words.isEmpty()) {
            return null;
        }
        return (root, query, cb) -> cb.and(words.stream()
                .map(word -> matchesWord(root, query, cb, "%" + escapeLike(word) + "%"))
                .toArray(Predicate[]::new));
    }

    private static Predicate matchesWord(
            Root<Recipe> root, CriteriaQuery<?> query, CriteriaBuilder cb, String pattern) {
        Subquery<Long> ingredientMatch = query.subquery(Long.class);
        var ingredient = ingredientMatch.from(RecipeIngredient.class);
        ingredientMatch.select(cb.literal(1L))
                .where(cb.and(
                        cb.equal(ingredient.get("recipe"), root),
                        cb.like(cb.lower(ingredient.get("name")), pattern, LIKE_ESCAPE)));

        Subquery<Long> stepMatch = query.subquery(Long.class);
        var step = stepMatch.from(RecipeStep.class);
        stepMatch.select(cb.literal(1L))
                .where(cb.and(
                        cb.equal(step.get("recipe"), root),
                        cb.like(lowerClob(cb, step.get("instruction")), pattern, LIKE_ESCAPE)));

        return cb.or(
                cb.like(cb.lower(root.get("title")), pattern, LIKE_ESCAPE),
                cb.like(lowerClob(cb, root.get("description")), pattern, LIKE_ESCAPE),
                cb.like(cb.lower(cb.coalesce(root.get("sourceName"), "")), pattern, LIKE_ESCAPE),
                cb.like(lowerClob(cb, root.get("personalNotes")), pattern, LIKE_ESCAPE),
                cb.exists(ingredientMatch),
                cb.exists(stepMatch));
    }

    public static Specification<Recipe> idNotIn(Collection<Long> ids) {
        if (ids == null || ids.isEmpty()) {
            return null;
        }
        return (root, query, cb) -> cb.not(root.get("id").in(ids));
    }

    /**
     * Hibernate refuses lower() on CLOB-mapped columns; H2's LCASE alias is passed through as-is.
     * A NULL column simply fails the LIKE, which is what we want.
     */
    private static Expression<String> lowerClob(CriteriaBuilder cb, Expression<String> column) {
        return cb.function("LCASE", String.class, column);
    }

    /** Makes the user's % and _ literal instead of LIKE wildcards. */
    private static String escapeLike(String value) {
        return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }

    public static Specification<Recipe> hasCategorySlug(String slug) {
        if (slug == null || slug.isBlank()) {
            return null;
        }
        return (root, query, cb) -> {
            Join<Recipe, Category> category = root.join("category");
            return cb.equal(category.get("slug"), slug);
        };
    }

    public static Specification<Recipe> favoriteOnly(Boolean favorite) {
        if (favorite == null || !favorite) {
            return null;
        }
        return (root, query, cb) -> cb.isTrue(root.get("favorite"));
    }

    public static Specification<Recipe> wantToCookOnly(Boolean wantToCook) {
        if (wantToCook == null || !wantToCook) {
            return null;
        }
        return (root, query, cb) -> cb.isTrue(root.get("wantToCook"));
    }

    public static Specification<Recipe> neverCookedOnly(Boolean neverCooked) {
        if (neverCooked == null || !neverCooked) {
            return null;
        }
        return (root, query, cb) -> {
            Subquery<Long> cooked = query.subquery(Long.class);
            var log = cooked.from(CookLog.class);
            cooked.select(cb.literal(1L)).where(cb.equal(log.get("recipe"), root));
            return cb.not(cb.exists(cooked));
        };
    }

    public static Specification<Recipe> hasDifficulty(Difficulty difficulty) {
        if (difficulty == null) {
            return null;
        }
        return (root, query, cb) -> cb.equal(root.get("difficulty"), difficulty);
    }

    public static Specification<Recipe> maxTotalMinutes(Integer maxMinutes) {
        if (maxMinutes == null) {
            return null;
        }
        return (root, query, cb) -> cb.and(
                cb.isNotNull(root.get("totalMinutes")),
                cb.lessThanOrEqualTo(root.get("totalMinutes"), maxMinutes));
    }
}
