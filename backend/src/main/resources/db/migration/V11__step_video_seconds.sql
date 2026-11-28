-- Where each step starts in the source video, so the detail page can jump the embedded player there
-- (docs/improvement/designs/recipe-detail-v2.md §1.2).
ALTER TABLE recipe_steps ADD COLUMN video_seconds INT;

-- The built-in recipe formats gained videoTimestamp. As in V5/V8, drop each user's *unedited*
-- built-in so seedBuiltins() re-creates it from the classpath; edited and archived ones are kept.
DELETE FROM templates
 WHERE is_builtin = TRUE
   AND archived = FALSE
   AND current_version_no = 1;
