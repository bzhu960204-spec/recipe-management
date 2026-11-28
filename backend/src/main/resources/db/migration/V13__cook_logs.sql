-- Cooking log and "want to cook" list (docs/improvement/designs/cooking-log.md §2).
-- The owner comes from the recipe, so there is no owner_id here.
CREATE TABLE cook_logs (
    id         BIGINT AUTO_INCREMENT PRIMARY KEY,
    recipe_id  BIGINT         NOT NULL,
    cooked_on  DATE           NOT NULL,
    rating     INT,
    servings   DECIMAL(12, 4),
    notes      CLOB,
    image_key  VARCHAR(160),
    created_at TIMESTAMP      NOT NULL,
    updated_at TIMESTAMP      NOT NULL,
    CONSTRAINT fk_cook_logs_recipe FOREIGN KEY (recipe_id) REFERENCES recipes (id) ON DELETE CASCADE,
    CONSTRAINT ck_cook_logs_rating CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)
);
CREATE INDEX idx_cook_logs_recipe ON cook_logs (recipe_id, cooked_on);

ALTER TABLE recipes ADD COLUMN want_to_cook BOOLEAN NOT NULL DEFAULT FALSE;
