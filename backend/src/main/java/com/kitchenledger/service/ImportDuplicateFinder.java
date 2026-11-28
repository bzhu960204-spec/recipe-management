package com.kitchenledger.service;

import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.repository.RecipeRepository.RecipeIdentity;
import com.kitchenledger.web.dto.ImportPreviewResponse;
import com.kitchenledger.web.dto.ImportPreviewResponse.Duplicate;
import com.kitchenledger.web.dto.ImportPreviewResponse.MatchedBy;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * Flags previewed recipes that look like ones already in the library, so re-importing the same video
 * does not silently create a second copy. Matching is done in memory: a personal library is small.
 */
@Service
public class ImportDuplicateFinder {

    private final RecipeRepository recipeRepository;

    public ImportDuplicateFinder(RecipeRepository recipeRepository) {
        this.recipeRepository = recipeRepository;
    }

    @Transactional(readOnly = true)
    public ImportPreviewResponse annotate(Long ownerId, ImportPreviewResponse preview) {
        List<RecipeIdentity> existing = recipeRepository.findIdentitiesByOwnerId(ownerId);
        List<ImportPreviewResponse.Item> items = preview.items().stream()
                .map(item -> item.withDuplicates(find(item.recipe(), existing)))
                .toList();
        return new ImportPreviewResponse(preview.recipeCount(), items);
    }

    static List<Duplicate> find(RecipeUpsertRequest recipe, List<RecipeIdentity> existing) {
        String source = sourceKey(recipe.source() == null ? null : recipe.source().url()).orElse(null);
        String title = titleKey(recipe.title()).orElse(null);

        List<Duplicate> found = new ArrayList<>();
        for (RecipeIdentity candidate : existing) {
            if (source != null && source.equals(sourceKey(candidate.getSourceUrl()).orElse(null))) {
                found.add(new Duplicate(candidate.getId(), candidate.getTitle(), MatchedBy.SOURCE));
            } else if (title != null && title.equals(titleKey(candidate.getTitle()).orElse(null))) {
                found.add(new Duplicate(candidate.getId(), candidate.getTitle(), MatchedBy.TITLE));
            }
        }
        // Same source is the stronger signal, so it comes first and becomes the default "replace" target.
        found.sort((a, b) -> a.matchedBy().compareTo(b.matchedBy()));
        return found;
    }

    /**
     * YouTube links compare by video id, so youtu.be, watch and shorts URLs of one video match. Anything
     * else is compared without scheme, "www.", query, fragment and trailing slash.
     */
    static Optional<String> sourceKey(String url) {
        if (url == null || url.isBlank()) {
            return Optional.empty();
        }
        Optional<String> videoId = SourceThumbnailService.youTubeVideoId(url);
        if (videoId.isPresent()) {
            return Optional.of("youtube:" + videoId.get());
        }
        String key = url.trim().toLowerCase(Locale.ROOT)
                .replaceFirst("^[a-z][a-z0-9+.-]*://", "")
                .replaceFirst("^www\\.", "")
                .replaceFirst("[?#].*$", "")
                .replaceFirst("/+$", "");
        return key.isEmpty() ? Optional.empty() : Optional.of(key);
    }

    private static Optional<String> titleKey(String title) {
        if (title == null || title.isBlank()) {
            return Optional.empty();
        }
        return Optional.of(title.trim().toLowerCase(Locale.ROOT));
    }
}
