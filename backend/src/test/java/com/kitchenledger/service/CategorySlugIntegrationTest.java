package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.web.dto.RecipeDetailResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import db.migration.V10__normalize_category_slugs;
import org.flywaydb.core.api.configuration.Configuration;
import org.flywaydb.core.api.migration.Context;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import javax.sql.DataSource;
import java.sql.Connection;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** Bug B8: categories whose slug predates the CJK-preserving slug rules. */
class CategorySlugIntegrationTest extends IntegrationTestSupport {

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private DataSource dataSource;

    private long insertCategory(Long owner, String name, String slug, String cover) {
        jdbc.update("INSERT INTO categories (owner_id, name, slug, cover_image_key, sort_order, created_at)"
                + " VALUES (?, ?, ?, ?, 0, CURRENT_TIMESTAMP)", owner, name, slug, cover);
        return jdbc.queryForObject("SELECT id FROM categories WHERE owner_id = ? AND slug = ?", Long.class, owner, slug);
    }

    private static RecipeUpsertRequest inCategory(String title, String category) {
        return new RecipeUpsertRequest(title, null, null, null, null, null, null, null, null, null, null,
                category, List.of(), List.of(), null, null);
    }

    @Test
    @DisplayName("saving a recipe reuses a legacy-slug category instead of duplicating it")
    void reusesLegacySlugCategory() {
        Long owner = adminId();
        long legacyId = insertCategory(owner, "鸡", "item", null);
        int before = jdbc.queryForObject("SELECT COUNT(*) FROM categories WHERE owner_id = ?", Integer.class, owner);

        RecipeDetailResponse saved = recipeService.create(owner, inCategory("宫保鸡丁", "鸡"));

        assertThat(saved.category().id()).isEqualTo(legacyId);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM categories WHERE owner_id = ?", Integer.class, owner))
                .isEqualTo(before);
    }

    @Test
    @DisplayName("V10 merges same-name duplicates into the oldest and recomputes legacy slugs")
    void migrationMergesAndReslugs() throws Exception {
        Long owner = adminId();
        jdbc.update("DELETE FROM categories WHERE owner_id = ? AND slug IN ('item', '鱼')", owner);
        long legacy = insertCategory(owner, "鱼", "item", null);
        long duplicate = insertCategory(owner, "鱼", "鱼", "ab/0123456789abcdef0123456789abcdef.jpg");
        Long recipeId = recipeService.create(owner, inCategory("炸鱼柳", "鱼")).id();
        jdbc.update("UPDATE recipes SET category_id = ? WHERE id = ?", duplicate, recipeId);

        try (Connection connection = dataSource.getConnection()) {
            new V10__normalize_category_slugs().migrate(contextFor(connection));
        }

        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM categories WHERE id = ?", Integer.class, duplicate))
                .isZero();
        assertThat(jdbc.queryForObject("SELECT slug FROM categories WHERE id = ?", String.class, legacy))
                .isEqualTo("鱼");
        assertThat(jdbc.queryForObject("SELECT cover_image_key FROM categories WHERE id = ?", String.class, legacy))
                .isEqualTo("ab/0123456789abcdef0123456789abcdef.jpg");
        assertThat(jdbc.queryForObject("SELECT category_id FROM recipes WHERE id = ?", Long.class, recipeId))
                .isEqualTo(legacy);
    }

    private static Context contextFor(Connection connection) {
        return new Context() {
            @Override
            public Configuration getConfiguration() {
                return null;
            }

            @Override
            public Connection getConnection() {
                return connection;
            }
        };
    }
}
