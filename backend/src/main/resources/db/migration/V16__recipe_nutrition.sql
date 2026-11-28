-- Per-serving nutrition estimate (docs/improvement/designs/nutrition.md §2). Values are for one of
-- base_servings, or for the whole recipe when it has no base servings. Separate columns rather than
-- one JSON field, so a later "≤ 500 kcal" filter or sort stays a plain query.
ALTER TABLE recipes ADD COLUMN nutrition_kcal      DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_protein_g DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_fat_g     DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_carbs_g   DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_fiber_g   DECIMAL(8,1);
ALTER TABLE recipes ADD COLUMN nutrition_sodium_mg DECIMAL(8,1);
-- IMPORTED | ESTIMATED | MANUAL
ALTER TABLE recipes ADD COLUMN nutrition_source    VARCHAR(16);

-- The recipe-extraction format gained "nutrition". As in V5/V8/V11, drop each user's *unedited*
-- built-in so seedBuiltins() re-creates it from the classpath; edited and archived ones are kept.
DELETE FROM templates
 WHERE is_builtin = TRUE
   AND archived = FALSE
   AND current_version_no = 1;
