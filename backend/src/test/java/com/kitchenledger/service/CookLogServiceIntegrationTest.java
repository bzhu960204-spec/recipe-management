package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.domain.Role;
import com.kitchenledger.repository.CookLogRepository;
import com.kitchenledger.web.dto.CookLogRequest;
import com.kitchenledger.web.dto.CookLogResponse;
import com.kitchenledger.web.dto.CreateUserRequest;
import com.kitchenledger.web.dto.RecipeSummaryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.error.NotFoundException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CookLogServiceIntegrationTest extends IntegrationTestSupport {

    /** Smallest byte sequence the image store accepts as a PNG. */
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0, 0, 0, 0, 0};

    private static final LocalDate TODAY = LocalDate.now();

    @Autowired
    private CookLogService cookLogService;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private UserService userService;

    @Autowired
    private CookLogRepository cookLogRepository;

    @Autowired
    private ImageStorageService imageStorage;

    private Long recipe(Long owner, String title) {
        return recipeService.create(owner, new RecipeUpsertRequest(title, null, null, null, null, null, null, null,
                null, null, null, null, List.of(), List.of(), null, null)).id();
    }

    private static CookLogRequest cooked(LocalDate on, Integer rating) {
        return new CookLogRequest(on, rating, null, null);
    }

    private Path stored(String key) {
        return imageStorage.root().resolve(key);
    }

    @Test
    @DisplayName("another user's recipe and its logs are a 404")
    void logsAreScopedToTheRecipeOwner() {
        Long admin = adminId();
        Long recipeId = recipe(admin, "Private stew");
        Long logId = cookLogService.create(admin, recipeId, cooked(TODAY, 4)).log().id();
        Long other = userService.create(new CreateUserRequest(
                "cook-" + UUID.randomUUID().toString().substring(0, 8), "password123", null, null, Role.USER)).id();

        assertThatThrownBy(() -> cookLogService.list(other, recipeId)).isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> cookLogService.create(other, recipeId, cooked(TODAY, null)))
                .isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> cookLogService.update(other, recipeId, logId, cooked(TODAY, 1)))
                .isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> cookLogService.delete(other, recipeId, logId)).isInstanceOf(NotFoundException.class);
        assertThat(cookLogService.between(other, null, null)).isEmpty();
    }

    @Test
    @DisplayName("logging a cook takes the recipe off the want-to-cook list and updates the summary")
    void loggingUpdatesFlagsAndSummary() {
        Long owner = adminId();
        Long recipeId = recipe(owner, "Wanted soup");
        recipeService.setWantToCook(owner, recipeId, true);

        CookLogResponse.Created first = cookLogService.create(owner, recipeId, cooked(TODAY.minusDays(10), 3));
        CookLogResponse.Created second = cookLogService.create(owner, recipeId, cooked(TODAY.minusDays(2), 5));

        assertThat(first.removedFromWantToCook()).isTrue();
        assertThat(second.removedFromWantToCook()).isFalse();
        RecipeSummaryResponse summary = summaries(owner, "Wanted soup", null, null, null).get(0);
        assertThat(summary.wantToCook()).isFalse();
        assertThat(summary.cookCount()).isEqualTo(2);
        assertThat(summary.lastCookedOn()).isEqualTo(TODAY.minusDays(2));
        assertThat(cookLogService.list(owner, recipeId)).extracting(CookLogResponse::rating).containsExactly(5, 3);
    }

    @Test
    @DisplayName("sorting by last cooked or cook count puts never-cooked recipes last; filters narrow the list")
    void sortsAndFilters() {
        Long owner = adminId();
        String prefix = "Qq" + UUID.randomUUID().toString().substring(0, 6);
        Long often = recipe(owner, prefix + " often");
        Long recent = recipe(owner, prefix + " recent");
        Long never = recipe(owner, prefix + " never");
        cookLogService.create(owner, often, cooked(TODAY.minusDays(30), null));
        cookLogService.create(owner, often, cooked(TODAY.minusDays(20), null));
        cookLogService.create(owner, recent, cooked(TODAY, null));
        recipeService.setWantToCook(owner, never, true);

        assertThat(titles(summaries(owner, prefix, Sort.by(Sort.Direction.DESC, "lastCookedOn"), null, null)))
                .containsExactly(prefix + " recent", prefix + " often", prefix + " never");
        assertThat(titles(summaries(owner, prefix, Sort.by(Sort.Direction.DESC, "cookCount"), null, null)))
                .containsExactly(prefix + " often", prefix + " recent", prefix + " never");
        assertThat(titles(summaries(owner, prefix, null, true, null))).containsExactly(prefix + " never");
        assertThat(titles(summaries(owner, prefix, null, null, true))).containsExactly(prefix + " never");
    }

    @Test
    @DisplayName("deleting a log or its recipe removes the photos once the change commits")
    void photosAreCleanedUp() {
        Long owner = adminId();
        Long recipeId = recipe(owner, "Photogenic pie");
        Long kept = cookLogService.create(owner, recipeId, cooked(TODAY, null)).log().id();
        Long removed = cookLogService.create(owner, recipeId, cooked(TODAY, null)).log().id();
        String keptKey = cookLogService.setImageKey(owner, recipeId, kept, imageStorage.store(PNG)).imageKey();
        String removedKey = cookLogService.setImageKey(owner, recipeId, removed, imageStorage.store(PNG)).imageKey();

        cookLogService.delete(owner, recipeId, removed);
        assertThat(Files.exists(stored(removedKey))).isFalse();
        assertThat(Files.exists(stored(keptKey))).isTrue();

        recipeService.delete(owner, recipeId);
        assertThat(Files.exists(stored(keptKey))).isFalse();
        assertThat(cookLogRepository.findById(kept)).isEmpty();
    }

    @Test
    @DisplayName("logs across recipes carry the recipe's category and cover for the stats page")
    void entriesCarryCategoryAndCover() {
        Long owner = adminId();
        String category = "Stats " + UUID.randomUUID().toString().substring(0, 6);
        Long filed = recipeService.create(owner, new RecipeUpsertRequest("Filed stew", null, null, null,
                "cover-key.png", null, null, null, null, null, null, category, List.of(), List.of(), null, null)).id();
        Long loose = recipe(owner, "Loose stew");
        LocalDate day = TODAY.minusYears(3);
        cookLogService.create(owner, filed, cooked(day, 4));
        cookLogService.create(owner, loose, cooked(day, null));

        List<CookLogResponse.Entry> entries = cookLogService.between(owner, day, day);

        assertThat(entries).hasSize(2);
        CookLogResponse.Entry withCategory = entries.stream()
                .filter(e -> e.recipeId().equals(filed)).findFirst().orElseThrow();
        assertThat(withCategory.categoryName()).isEqualTo(category);
        assertThat(withCategory.categoryId()).isNotNull();
        assertThat(withCategory.recipeImageKey()).isEqualTo("cover-key.png");
        assertThat(withCategory.rating()).isEqualTo(4);
        CookLogResponse.Entry without = entries.stream()
                .filter(e -> e.recipeId().equals(loose)).findFirst().orElseThrow();
        assertThat(without.categoryId()).isNull();
        assertThat(without.categoryName()).isNull();
        assertThat(without.recipeImageKey()).isNull();
    }

    private List<RecipeSummaryResponse> summaries(
            Long owner, String query, Sort sort, Boolean wantToCook, Boolean neverCooked) {
        RecipeService.SearchFilters filters = new RecipeService.SearchFilters(
                query, null, null, null, null, wantToCook, neverCooked, List.of(), List.of());
        PageRequest page = sort == null ? PageRequest.of(0, 50) : PageRequest.of(0, 50, sort);
        return recipeService.search(owner, filters, page).getContent();
    }

    private static List<String> titles(List<RecipeSummaryResponse> summaries) {
        return summaries.stream().map(RecipeSummaryResponse::title).toList();
    }
}
