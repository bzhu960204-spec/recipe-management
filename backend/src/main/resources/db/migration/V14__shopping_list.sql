-- Shopping list (docs/improvement/designs/shopping-list.md §2). One list per user, kept on the server
-- so it can be filled on a computer and ticked off on a phone. Rows are snapshots: editing a recipe
-- later does not change what is already on the list.
CREATE TABLE shopping_items (
    id              BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_id        BIGINT         NOT NULL,
    name            VARCHAR(255)   NOT NULL,
    name_key        VARCHAR(255)   NOT NULL,
    quantity        DECIMAL(12, 4),
    unit            VARCHAR(48),
    canonical_unit  VARCHAR(48),
    checked         BOOLEAN        NOT NULL DEFAULT FALSE,
    sort_order      INT            NOT NULL DEFAULT 0,
    note            VARCHAR(255),
    created_at      TIMESTAMP      NOT NULL,
    updated_at      TIMESTAMP      NOT NULL,
    CONSTRAINT fk_shopping_owner FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
);
CREATE INDEX idx_shopping_owner ON shopping_items (owner_id, name_key);

-- Which recipes a row came from, for "from: tomato egg, tomato soup".
CREATE TABLE shopping_item_sources (
    item_id    BIGINT NOT NULL,
    recipe_id  BIGINT NOT NULL,
    PRIMARY KEY (item_id, recipe_id),
    CONSTRAINT fk_sis_item   FOREIGN KEY (item_id)   REFERENCES shopping_items (id) ON DELETE CASCADE,
    CONSTRAINT fk_sis_recipe FOREIGN KEY (recipe_id) REFERENCES recipes (id) ON DELETE CASCADE
);
