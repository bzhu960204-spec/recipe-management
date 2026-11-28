package com.kitchenledger.service;

import com.kitchenledger.repository.RecipeRepository.RecipeIdentity;
import com.kitchenledger.web.dto.ImportPreviewResponse.Duplicate;
import com.kitchenledger.web.dto.ImportPreviewResponse.MatchedBy;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class ImportDuplicateFinderTest {

    private static RecipeIdentity existing(long id, String title, String sourceUrl) {
        return new RecipeIdentity() {
            @Override
            public Long getId() {
                return id;
            }

            @Override
            public String getTitle() {
                return title;
            }

            @Override
            public String getSourceUrl() {
                return sourceUrl;
            }
        };
    }

    private static RecipeUpsertRequest imported(String title, String sourceUrl) {
        return new RecipeUpsertRequest(title, null, new RecipeUpsertRequest.SourceInput(sourceUrl, null, null),
                null, null, null, null, null, null, null, null, null, List.of(), List.of(), null, null);
    }

    @Test
    @DisplayName("every YouTube link shape of one video counts as the same source")
    void youTubeLinksMatchByVideoId() {
        List<RecipeIdentity> library = List.of(existing(12, "炸鱼柳", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30"));

        assertThat(ImportDuplicateFinder.find(imported("Fish", "https://youtu.be/dQw4w9WgXcQ"), library))
                .containsExactly(new Duplicate(12L, "炸鱼柳", MatchedBy.SOURCE));
        assertThat(ImportDuplicateFinder.find(imported("Fish", "https://youtube.com/shorts/dQw4w9WgXcQ"), library))
                .hasSize(1);
        assertThat(ImportDuplicateFinder.find(imported("Fish", "https://youtu.be/aaaaaaaaaaa"), library)).isEmpty();
    }

    @Test
    @DisplayName("other links ignore scheme, www, query and trailing slash")
    void webLinksAreNormalised() {
        assertThat(ImportDuplicateFinder.sourceKey("https://www.Example.com/fish/?utm=x#top"))
                .contains("example.com/fish");
        assertThat(ImportDuplicateFinder.sourceKey("http://example.com/fish")).contains("example.com/fish");
    }

    @Test
    @DisplayName("titles match ignoring case and surrounding spaces; source matches come first")
    void titlesMatchLoosely() {
        List<RecipeIdentity> library = List.of(
                existing(1, "Fish Fingers", null),
                existing(2, "Something else", "https://example.com/fish"));

        assertThat(ImportDuplicateFinder.find(imported("  fish fingers ", "https://example.com/fish/"), library))
                .extracting(Duplicate::recipeId, Duplicate::matchedBy)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(2L, MatchedBy.SOURCE),
                        org.assertj.core.groups.Tuple.tuple(1L, MatchedBy.TITLE));
        assertThat(ImportDuplicateFinder.find(imported("Fish fingers v2", null), library)).isEmpty();
    }
}
