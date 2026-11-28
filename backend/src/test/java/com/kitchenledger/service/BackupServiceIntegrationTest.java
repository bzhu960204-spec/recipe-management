package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.nio.file.Files;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class BackupServiceIntegrationTest extends IntegrationTestSupport {

    /** Smallest byte sequence the image store accepts as a PNG. */
    private static final byte[] PNG = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0, 0, 0, 0, 0};

    @Autowired
    private BackupService backupService;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private RecipeRepository recipeRepository;

    @Autowired
    private ImageStorageService imageStorage;

    @Test
    @DisplayName("restore brings back recipes and images, and keeps a pre-restore safety copy")
    void backupAndRestore() throws Exception {
        Long owner = adminId();
        RecipeDetailResponse kept = recipeService.create(owner, new RecipeUpsertRequest(
                "Backed up", null, null, null, null, null, null, null, null, "mine", "from the video", null,
                List.of(), List.of(), null, null));
        String imageKey = imageStorage.store(PNG);
        recipeService.setImageKey(owner, kept.id(), imageKey);

        BackupService.BackupInfo backup = backupService.create(BackupService.Kind.MANUAL);

        recipeService.delete(owner, kept.id());
        assertThat(Files.exists(imageStorage.root().resolve(imageKey))).isFalse();

        backupService.restore(backup.name());

        RecipeDetailResponse restored = recipeService.get(adminId(), kept.id());
        assertThat(restored.title()).isEqualTo("Backed up");
        assertThat(restored.personalNotes()).isEqualTo("mine");
        assertThat(restored.tips()).isEqualTo("from the video");
        assertThat(Files.readAllBytes(imageStorage.root().resolve(imageKey))).isEqualTo(PNG);
        assertThat(backupService.list())
                .anyMatch(info -> info.kind() == BackupService.Kind.PRE_RESTORE);
        assertThat(recipeRepository.count()).isPositive();
    }
}
