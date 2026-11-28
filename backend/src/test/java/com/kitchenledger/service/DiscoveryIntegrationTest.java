package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.repository.CategoryRepository;
import com.kitchenledger.web.dto.CategoryResponse;
import com.kitchenledger.web.dto.RecipeSummaryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest.IngredientInput;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import java.nio.file.Files;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Finding and organising recipes: ingredients on hand, search words, random pick, category management. */
class DiscoveryIntegrationTest extends IntegrationTestSupport {

    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0, 0, 0, 0, 0};

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private CategoryService categoryService;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private ImageStorageService imageStorage;

    private static String unique() {
        return "zx" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static IngredientInput ingredient(String name, boolean optional) {
        return new IngredientInput(null, null, null, null, null, name, null, null, null, optional);
    }

    private Long recipe(String title, String category, Integer minutes, IngredientInput... ingredients) {
        return recipeService.create(adminId(), new RecipeUpsertRequest(title, null, null, null, null, null,
                minutes == null ? null : new RecipeUpsertRequest.TimesInput(null, null, minutes),
                null, null, null, null, category, List.of(ingredients), List.of(), null, null)).id();
    }

    private static RecipeService.SearchFilters filters(String query, Integer maxMinutes, List<String> have) {
        return new RecipeService.SearchFilters(query, null, null, null, maxMinutes, null, null, have,
                List.of("salt", "oil"));
    }

    @Test
    @DisplayName("ingredients on hand rank by matches, then by fewest missing, ignoring optional and pantry items")
    void ranksByIngredientsOnHand() {
        String tag = unique();
        recipe(tag + " omelette", null, null,
                ingredient("Free-range eggs", false), ingredient("salt", false), ingredient("chives", true));
        recipe(tag + " shakshuka", null, null,
                ingredient("eggs", false), ingredient("tomato", false), ingredient("cumin", false));
        recipe(tag + " tomato salad", null, null, ingredient("tomato", false), ingredient("olive oil", false));
        recipe(tag + " toast", null, null, ingredient("bread", false));

        List<RecipeSummaryResponse> results = recipeService.search(adminId(),
                filters(tag, null, List.of("egg", "tomato")), PageRequest.of(0, 10, Sort.by("title"))).getContent();

        assertThat(results).extracting(RecipeSummaryResponse::title)
                .containsExactly(tag + " shakshuka", tag + " omelette", tag + " tomato salad");
        assertThat(results.get(0).matchedCount()).isEqualTo(2);
        assertThat(results.get(0).missing()).containsExactly("cumin");
        assertThat(results.get(1).missingCount()).isZero();
        assertThat(results.get(2).missingCount()).isZero();
    }

    @Test
    @DisplayName("ingredient matching combines with other filters and pages through the ranking")
    void ingredientMatchingFiltersAndPages() {
        String tag = unique();
        for (int index = 0; index < 3; index++) {
            recipe(tag + " quick " + index, null, 10, ingredient("rice", false), ingredient("x" + index, false));
        }
        recipe(tag + " slow", null, 90, ingredient("rice", false));

        Page<RecipeSummaryResponse> first = recipeService.search(
                adminId(), filters(tag, 30, List.of("rice")), PageRequest.of(0, 2));
        Page<RecipeSummaryResponse> second = recipeService.search(
                adminId(), filters(tag, 30, List.of("rice")), PageRequest.of(1, 2));

        assertThat(first.getTotalElements()).isEqualTo(3);
        assertThat(first.getContent()).hasSize(2);
        assertThat(second.getContent()).hasSize(1);
        List<String> titles = new ArrayList<>();
        first.getContent().forEach(summary -> titles.add(summary.title()));
        second.getContent().forEach(summary -> titles.add(summary.title()));
        assertThat(titles).doesNotHaveDuplicates().noneMatch(title -> title.endsWith("slow"));
    }

    @Test
    @DisplayName("every search word must match somewhere, and full-width input matches half-width text")
    void searchWordsAreAndedAndNormalised() {
        String tag = unique();
        recipe(tag + " Mapo Tofu", null, null, ingredient("tofu", false), ingredient("chili bean paste", false));
        recipe(tag + " Tofu Soup", null, null, ingredient("tofu", false));

        assertThat(titles(tag + " tofu chili")).containsExactly(tag + " Mapo Tofu");
        assertThat(titles(tag + "　ＭＡＰＯ")).containsExactly(tag + " Mapo Tofu");
        assertThat(titles(tag + " tofu")).hasSize(2);
    }

    @Test
    @DisplayName("random stays inside the filters, avoids recent picks while it can, and is empty with no match")
    void randomRespectsFiltersAndExclusions() {
        String tag = unique();
        Long a = recipe(tag + " a", null, 10);
        Long b = recipe(tag + " b", null, 10);
        recipe(tag + " slow", null, 120);

        RecipeService.SearchFilters quick = filters(tag, 30, List.of());
        Set<Long> seen = new HashSet<>();
        for (int attempt = 0; attempt < 20; attempt++) {
            seen.add(recipeService.randomId(adminId(), quick, List.of()).orElseThrow());
        }
        assertThat(seen).containsExactlyInAnyOrder(a, b);
        for (int attempt = 0; attempt < 10; attempt++) {
            assertThat(recipeService.randomId(adminId(), quick, List.of(a))).contains(b);
        }
        assertThat(recipeService.randomId(adminId(), quick, List.of(a, b))).isPresent();
        assertThat(recipeService.randomId(adminId(), filters(unique(), null, List.of()), List.of())).isEmpty();

        Long leek = recipe(tag + " leek", null, 10, ingredient("leek", false));
        for (int attempt = 0; attempt < 10; attempt++) {
            assertThat(recipeService.randomId(adminId(), filters(tag, 30, List.of("leek")), List.of())).contains(leek);
        }
    }

    @Test
    @DisplayName("merging moves the recipes, deletes the source and keeps the target's own cover")
    void mergeMovesRecipesAndHandlesCovers() {
        String tag = unique();
        Long recipeId = recipe(tag + " dish", tag + " Fish", null);
        recipe(tag + " other", tag + " Seafood", null);
        Long source = categoryId(tag + " Fish");
        Long target = categoryId(tag + " Seafood");
        String sourceCover = imageStorage.store(PNG);
        String targetCover = imageStorage.store(PNG);
        categoryService.update(adminId(), source, null, null, sourceCover);
        categoryService.update(adminId(), target, null, null, targetCover);

        CategoryResponse merged = categoryService.merge(adminId(), source, target);

        assertThat(merged.recipeCount()).isEqualTo(2);
        assertThat(merged.coverImageKey()).isEqualTo(targetCover);
        assertThat(categoryRepository.findById(source)).isEmpty();
        assertThat(recipeService.get(adminId(), recipeId).category().id()).isEqualTo(target);
        assertThat(Files.exists(imageStorage.root().resolve(sourceCover))).isFalse();
    }

    @Test
    @DisplayName("a target without a cover inherits the source's")
    void mergeInheritsCover() {
        String tag = unique();
        recipe(tag + " dish", tag + " A", null);
        recipe(tag + " other", tag + " B", null);
        Long source = categoryId(tag + " A");
        String cover = imageStorage.store(PNG);
        categoryService.update(adminId(), source, null, null, cover);

        CategoryResponse merged = categoryService.merge(adminId(), source, categoryId(tag + " B"));

        assertThat(merged.coverImageKey()).isEqualTo(cover);
        assertThat(Files.exists(imageStorage.root().resolve(cover))).isTrue();
        assertThatThrownBy(() -> categoryService.merge(adminId(), merged.id(), merged.id()))
                .hasMessageContaining("different");
    }

    @Test
    @DisplayName("reordering writes the given order; new categories go to the end")
    void reorderWritesSortOrder() {
        String tag = unique();
        recipe(tag + " one", tag + " First", null);
        List<Long> ids = new ArrayList<>(categoryService.list(adminId()).stream().map(CategoryResponse::id).toList());
        Long moved = categoryId(tag + " First");
        ids.remove(moved);
        ids.add(0, moved);

        assertThat(categoryService.reorder(adminId(), ids)).extracting(CategoryResponse::id).containsExactlyElementsOf(ids);
        recipe(tag + " two", tag + " Newest", null);
        List<CategoryResponse> after = categoryService.list(adminId());
        assertThat(after.get(after.size() - 1).name()).isEqualTo(tag + " Newest");
        assertThatThrownBy(() -> categoryService.reorder(adminId(), List.of(moved)))
                .hasMessageContaining("exactly once");
    }

    private List<String> titles(String query) {
        return recipeService.search(adminId(), RecipeService.SearchFilters.of(query), PageRequest.of(0, 20))
                .getContent().stream().map(RecipeSummaryResponse::title).toList();
    }

    private Long categoryId(String name) {
        return categoryService.list(adminId()).stream()
                .filter(category -> category.name().equals(name))
                .findFirst().orElseThrow().id();
    }
}
