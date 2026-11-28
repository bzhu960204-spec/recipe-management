package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.domain.Role;
import com.kitchenledger.web.dto.CreateUserRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest.IngredientInput;
import com.kitchenledger.web.dto.ShoppingItemResponse;
import com.kitchenledger.web.error.NotFoundException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ShoppingListServiceIntegrationTest extends IntegrationTestSupport {

    @Autowired
    private ShoppingListService shopping;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private UserService userService;

    private static String unique() {
        return "sl" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private static IngredientInput ingredient(String name, String quantity, String unit) {
        return ingredient(name, quantity, unit, true, false);
    }

    private static IngredientInput ingredient(
            String name, String quantity, String unit, boolean scalable, boolean optional) {
        return new IngredientInput(null, null, quantity == null ? null : new BigDecimal(quantity), null, unit, name,
                null, null, scalable, optional);
    }

    private Long recipe(String title, Integer servings, IngredientInput... ingredients) {
        RecipeUpsertRequest.ServingsInput serves =
                servings == null ? null : new RecipeUpsertRequest.ServingsInput(new BigDecimal(servings), null);
        return recipeService.create(adminId(), new RecipeUpsertRequest(title, null, null, null, null, serves, null,
                null, null, null, null, null, List.of(ingredients), List.of(), null, null)).id();
    }

    private List<ShoppingItemResponse> lines(String name) {
        return shopping.list(adminId()).stream().filter(item -> item.name().equals(name)).toList();
    }

    @Test
    @DisplayName("same units add up and the line remembers every recipe it came from")
    void sameUnitsAddUp() {
        String tomato = unique();
        Long first = recipe("Egg and " + tomato, null, ingredient(tomato, "2", "个"));
        Long second = recipe(tomato + " soup", null, ingredient(tomato, "3", "个"));

        assertThat(shopping.addRecipe(adminId(), first, null, null)).isEqualTo(new ShoppingListService.AddResult(1, 0));
        assertThat(shopping.addRecipe(adminId(), second, null, null)).isEqualTo(new ShoppingListService.AddResult(0, 1));

        ShoppingItemResponse line = lines(tomato).get(0);
        assertThat(line.quantity()).isEqualByComparingTo("5");
        assertThat(line.sources()).extracting(ShoppingItemResponse.Source::id).containsExactly(first, second);
    }

    @Test
    @DisplayName("weights and volumes convert before adding; units that cannot convert stay apart")
    void convertibleUnitsMerge() {
        String soy = unique();
        String egg = unique();
        Long recipe = recipe("Fried rice " + soy, null,
                ingredient(soy, "1", "tbsp"), ingredient(soy, "15", "ml"),
                ingredient(egg, "3", "个"), ingredient(egg, "1", "盒"));

        shopping.addRecipe(adminId(), recipe, null, null);

        assertThat(lines(soy)).singleElement().satisfies(line -> {
            assertThat(line.quantity()).isEqualByComparingTo("30");
            assertThat(line.unit()).isEqualTo("ml");
        });
        assertThat(lines(egg)).extracting(ShoppingItemResponse::unit).containsExactly("个", "盒");
    }

    @Test
    @DisplayName("amounts scale to the chosen servings, except non-scalable ones; optional ones are skipped")
    void scalesAndSkipsOptional() {
        String rice = unique();
        String salt = unique();
        String chives = unique();
        Long recipe = recipe("Rice " + rice, 2,
                ingredient(rice, "300", "g"), ingredient(salt, "1", "tsp", false, false),
                ingredient(chives, "1", "bunch", true, true));

        shopping.addRecipe(adminId(), recipe, new BigDecimal("4"), null);

        assertThat(lines(rice).get(0).quantity()).isEqualByComparingTo("600");
        assertThat(lines(salt).get(0).quantity()).isEqualByComparingTo("1");
        assertThat(lines(chives)).isEmpty();
    }

    @Test
    @DisplayName("bought lines are never merged into; a line without an amount is kept once")
    void checkedLinesStayApart() {
        String onion = unique();
        String pepper = unique();
        Long recipe = recipe("Stew " + onion, null, ingredient(onion, "1", "个"), ingredient(pepper, null, null));
        shopping.addRecipe(adminId(), recipe, null, null);
        ShoppingItemResponse bought = lines(onion).get(0);
        shopping.update(adminId(), bought.id(), bought.name(), bought.quantity(), bought.unit(), true);

        shopping.addRecipe(adminId(), recipe, null, null);

        assertThat(lines(onion)).extracting(ShoppingItemResponse::checked).containsExactly(false, true);
        assertThat(lines(pepper)).singleElement().satisfies(line -> assertThat(line.quantity()).isNull());
    }

    @Test
    @DisplayName("typed lines are parsed; deleting the source recipe keeps the line; clear removes bought lines")
    void typedLinesAndClearing() {
        String milk = unique();
        ShoppingItemResponse typed = shopping.addText(adminId(), "2 l " + milk);
        assertThat(typed.quantity()).isEqualByComparingTo("2");
        assertThat(typed.unit()).isEqualTo("l");

        String flour = unique();
        Long recipe = recipe("Bread " + flour, null, ingredient(flour, "500", "g"));
        shopping.addRecipe(adminId(), recipe, null, null);
        recipeService.delete(adminId(), recipe);
        assertThat(lines(flour)).singleElement().satisfies(line -> assertThat(line.sources()).isEmpty());

        shopping.update(adminId(), typed.id(), typed.name(), typed.quantity(), typed.unit(), true);
        shopping.clear(adminId(), false);
        assertThat(lines(typed.name())).isEmpty();
        assertThat(lines(flour)).hasSize(1);
    }

    @Test
    @DisplayName("another user cannot add someone else's recipe or touch their lines")
    void scopedToOwner() {
        String name = unique();
        Long recipe = recipe("Private " + name, null, ingredient(name, "1", "个"));
        shopping.addRecipe(adminId(), recipe, null, null);
        Long itemId = lines(name).get(0).id();
        Long other = userService.create(new CreateUserRequest(
                "shop-" + unique(), "password123", null, null, Role.USER)).id();

        assertThatThrownBy(() -> shopping.addRecipe(other, recipe, null, null)).isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> shopping.delete(other, itemId)).isInstanceOf(NotFoundException.class);
        assertThat(shopping.list(other)).isEmpty();
    }
}
