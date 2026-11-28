package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Brings every category slug up to the current slug rules and merges same-name duplicates.
 * <p>
 * Early slugs dropped all non-ASCII letters, so every Chinese category name got the slug "item". Once
 * the rules kept CJK, saving such a recipe looked up the new slug, missed, and created a second
 * category with the same name (bug B8). Per owner, categories whose names now map to the same slug are
 * merged into the oldest one (recipes move across, a missing cover is inherited), then each survivor
 * gets its recomputed slug.
 */
public class V10__normalize_category_slugs extends BaseJavaMigration {

    // A frozen copy of com.kitchenledger.service.Slugs as of this migration, so later rule changes
    // cannot alter what this migration does.
    private static final Pattern NON_ALNUM = Pattern.compile("[^\\p{IsAlphabetic}\\p{IsDigit}]+");
    private static final Pattern EDGE_DASHES = Pattern.compile("(^-|-$)");

    static String slugOf(String value) {
        String normalized = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT);
        String slug = EDGE_DASHES.matcher(NON_ALNUM.matcher(normalized).replaceAll("-")).replaceAll("");
        return slug.isBlank() ? "item" : slug;
    }

    private record Row(long id, long ownerId, String name, String slug, String cover) {
    }

    @Override
    public void migrate(Context context) throws Exception {
        Connection connection = context.getConnection();

        Map<String, List<Row>> groups = new LinkedHashMap<>();
        try (Statement statement = connection.createStatement();
             ResultSet rows = statement.executeQuery(
                     "SELECT id, owner_id, name, slug, cover_image_key FROM categories ORDER BY owner_id, id")) {
            while (rows.next()) {
                Row row = new Row(rows.getLong(1), rows.getLong(2), rows.getString(3), rows.getString(4),
                        rows.getString(5));
                groups.computeIfAbsent(row.ownerId() + "/" + slugOf(row.name()), key -> new ArrayList<>()).add(row);
            }
        }

        List<Row> survivors = new ArrayList<>();
        for (List<Row> group : groups.values()) {
            Row keep = group.get(0);
            for (Row duplicate : group.subList(1, group.size())) {
                merge(connection, keep, duplicate);
                if (keep.cover() == null && duplicate.cover() != null) {
                    keep = new Row(keep.id(), keep.ownerId(), keep.name(), keep.slug(), duplicate.cover());
                }
            }
            survivors.add(keep);
        }

        // Two passes so a rename never collides with a slug another row is about to give up.
        List<Row> changing = survivors.stream().filter(row -> !slugOf(row.name()).equals(row.slug())).toList();
        try (PreparedStatement update = connection.prepareStatement("UPDATE categories SET slug = ? WHERE id = ?")) {
            for (Row row : changing) {
                update.setString(1, "tmp-migrate-" + row.id());
                update.setLong(2, row.id());
                update.executeUpdate();
            }
            for (Row row : changing) {
                update.setString(1, slugOf(row.name()));
                update.setLong(2, row.id());
                update.executeUpdate();
            }
        }
    }

    private static void merge(Connection connection, Row keep, Row duplicate) throws SQLException {
        try (PreparedStatement move = connection.prepareStatement(
                     "UPDATE recipes SET category_id = ? WHERE category_id = ?");
             PreparedStatement cover = connection.prepareStatement(
                     "UPDATE categories SET cover_image_key = ? WHERE id = ? AND cover_image_key IS NULL");
             PreparedStatement delete = connection.prepareStatement("DELETE FROM categories WHERE id = ?")) {
            move.setLong(1, keep.id());
            move.setLong(2, duplicate.id());
            move.executeUpdate();

            if (duplicate.cover() != null) {
                cover.setString(1, duplicate.cover());
                cover.setLong(2, keep.id());
                cover.executeUpdate();
            }

            delete.setLong(1, duplicate.id());
            delete.executeUpdate();
        }
    }
}
