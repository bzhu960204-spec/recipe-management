package db.migration;

import com.kitchenledger.service.ingredient.UnitNormalizer;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;

/**
 * Fills in recipe_ingredients.canonical_unit where it is missing but the unit is now recognised.
 * <p>
 * The canonical unit is only computed when an ingredient is saved, so rows saved before the Chinese
 * units were mapped (杯, 大勺, 小勺, …) still have none. The metric display (recipe-detail-v2 §3) keys off
 * it, and without this those recipes would never convert until edited.
 */
public class V12__backfill_canonical_units extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        Connection connection = context.getConnection();
        try (PreparedStatement select = connection.prepareStatement(
                     "SELECT id, unit FROM recipe_ingredients WHERE canonical_unit IS NULL AND unit IS NOT NULL");
             PreparedStatement update = connection.prepareStatement(
                     "UPDATE recipe_ingredients SET canonical_unit = ? WHERE id = ?");
             ResultSet rows = select.executeQuery()) {

            while (rows.next()) {
                String canonical = UnitNormalizer.canonical(rows.getString("unit")).orElse(null);
                if (canonical != null) {
                    update.setString(1, canonical);
                    update.setLong(2, rows.getLong("id"));
                    update.addBatch();
                }
            }
            update.executeBatch();
        }
    }
}
