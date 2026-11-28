package db.migration;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.Statement;

/**
 * Adds recipes.tips and moves imported source advice out of personal_notes.
 * <p>
 * Until now the importer put an LLM's "notes" (substitutions, storage, warnings) into personal_notes.
 * A recipe whose personal_notes still equal the "notes" in its original import payload never had them
 * edited by the cook, so they are source tips and move across. Anything the cook changed stays put.
 */
public class V9__recipe_tips extends BaseJavaMigration {

    @Override
    public void migrate(Context context) throws Exception {
        Connection connection = context.getConnection();
        try (Statement statement = connection.createStatement()) {
            statement.execute("ALTER TABLE recipes ADD COLUMN tips CLOB");
        }

        ObjectMapper mapper = new ObjectMapper();
        try (PreparedStatement select = connection.prepareStatement(
                     "SELECT id, personal_notes, import_payload FROM recipes"
                             + " WHERE personal_notes IS NOT NULL AND import_payload IS NOT NULL");
             PreparedStatement update = connection.prepareStatement(
                     "UPDATE recipes SET tips = personal_notes, personal_notes = NULL WHERE id = ?");
             ResultSet rows = select.executeQuery()) {

            while (rows.next()) {
                String notes = rows.getString("personal_notes");
                String importedNotes = importedNotes(mapper, rows.getString("import_payload"));
                if (importedNotes != null && importedNotes.trim().equals(notes.trim())) {
                    update.setLong(1, rows.getLong("id"));
                    update.addBatch();
                }
            }
            update.executeBatch();
        }
    }

    private static String importedNotes(ObjectMapper mapper, String payload) {
        try {
            JsonNode node = mapper.readTree(payload);
            JsonNode notes = node == null ? null : node.get("notes");
            return notes != null && notes.isTextual() ? notes.asText() : null;
        } catch (Exception ex) {
            return null;
        }
    }
}
