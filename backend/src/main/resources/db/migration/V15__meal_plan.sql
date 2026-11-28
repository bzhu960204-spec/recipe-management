-- Weekly meal plan (docs/improvement/designs/meal-plan.md §2). One row per dish in a meal; a meal can
-- hold several. A row without a recipe is free text ("takeaway", "leftovers"); when a recipe is deleted
-- its title is copied into `title` first, so the row stays readable.
CREATE TABLE meal_plan_entries (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id    BIGINT         NOT NULL,
    plan_date   DATE           NOT NULL,
    slot        VARCHAR(16)    NOT NULL,
    recipe_id   BIGINT,
    title       VARCHAR(255),
    servings    DECIMAL(12, 4),
    sort_order  INT            NOT NULL DEFAULT 0,
    cook_log_id BIGINT,
    shopped_at  TIMESTAMP,
    created_at  TIMESTAMP      NOT NULL,
    updated_at  TIMESTAMP      NOT NULL,
    CONSTRAINT fk_plan_owner  FOREIGN KEY (owner_id)    REFERENCES users (id)     ON DELETE CASCADE,
    CONSTRAINT fk_plan_recipe FOREIGN KEY (recipe_id)   REFERENCES recipes (id)   ON DELETE SET NULL,
    CONSTRAINT fk_plan_log    FOREIGN KEY (cook_log_id) REFERENCES cook_logs (id) ON DELETE SET NULL,
    CONSTRAINT ck_plan_slot   CHECK (slot IN ('BREAKFAST', 'LUNCH', 'DINNER'))
);
CREATE INDEX idx_plan_owner_date ON meal_plan_entries (owner_id, plan_date);
