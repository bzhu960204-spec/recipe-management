package com.kitchenledger.service;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.domain.MealSlot;
import com.kitchenledger.domain.Role;
import com.kitchenledger.web.dto.CookLogRequest;
import com.kitchenledger.web.dto.CreateUserRequest;
import com.kitchenledger.web.dto.MealPlanEntryResponse;
import com.kitchenledger.web.dto.RecipeUpsertRequest;
import com.kitchenledger.web.dto.RecipeUpsertRequest.IngredientInput;
import com.kitchenledger.web.dto.ShoppingItemResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

class MealPlanServiceIntegrationTest extends IntegrationTestSupport {

    /** A Monday. */
    private static final LocalDate MONDAY = LocalDate.of(2026, 11, 30);

    @Autowired
    private MealPlanService plan;

    @Autowired
    private ShoppingListService shopping;

    @Autowired
    private RecipeService recipeService;

    @Autowired
    private CookLogService cookLogService;

    @Autowired
    private UserService userService;

    /** Each test plans for its own user, so weeks and shopping lists never collide between tests. */
    private Long owner;

    @BeforeEach
    void newOwner() {
        owner = newUser();
    }

    private Long newUser() {
        return userService.create(new CreateUserRequest("plan-" + unique(), "password123", null, null, Role.USER))
                .id();
    }

    private static String unique() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }

    private Long recipe(String title, Integer servings, IngredientInput... ingredients) {
        RecipeUpsertRequest.ServingsInput serves =
                servings == null ? null : new RecipeUpsertRequest.ServingsInput(new BigDecimal(servings), null);
        return recipeService.create(owner, new RecipeUpsertRequest(title, null, null, null, null, serves, null,
                null, null, null, null, null, List.of(ingredients), List.of(), null, null)).id();
    }

    private static IngredientInput ingredient(String name, String quantity, String unit) {
        return new IngredientInput(null, null, new BigDecimal(quantity), null, unit, name, null, null, true, false);
    }

    private MealPlanEntryResponse add(LocalDate date, MealSlot slot, Long recipeId, String servings) {
        return plan.create(owner, new MealPlanService.NewEntry(
                date, slot, recipeId, null, servings == null ? null : new BigDecimal(servings)));
    }

    private MealPlanEntryResponse addText(LocalDate date, MealSlot slot, String title) {
        return plan.create(owner, new MealPlanService.NewEntry(date, slot, null, title, null));
    }

    private List<MealPlanEntryResponse> week(LocalDate monday) {
        return plan.list(owner, monday, monday.plusDays(6));
    }

    private static MealPlanService.EntryChanges moveTo(LocalDate date, MealSlot slot, Integer position) {
        return new MealPlanService.EntryChanges(date, slot, position, null, null, null);
    }

    @Test
    @DisplayName("lists a date range in day, meal and position order; servings default to the recipe's")
    void listsInPlanOrder() {
        Long soup = recipe("Soup", 2);
        add(MONDAY.plusDays(1), MealSlot.BREAKFAST, soup, null);
        addText(MONDAY, MealSlot.DINNER, "Takeaway");
        add(MONDAY, MealSlot.BREAKFAST, soup, "4");
        addText(MONDAY.plusDays(7), MealSlot.LUNCH, "Next week");

        List<MealPlanEntryResponse> entries = week(MONDAY);

        assertThat(entries).extracting(MealPlanEntryResponse::planDate, MealPlanEntryResponse::slot)
                .containsExactly(
                        tuple(MONDAY, MealSlot.BREAKFAST),
                        tuple(MONDAY, MealSlot.DINNER),
                        tuple(MONDAY.plusDays(1), MealSlot.BREAKFAST));
        assertThat(entries.get(0).servings()).isEqualByComparingTo("4");
        assertThat(entries.get(1).title()).isEqualTo("Takeaway");
        assertThat(entries.get(2).servings()).isEqualByComparingTo("2");
        assertThatThrownBy(() -> plan.list(owner, MONDAY, MONDAY.minusDays(1)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("moving a dish renumbers both meals; a position drops it in between")
    void movesAndReorders() {
        MealPlanEntryResponse a = addText(MONDAY, MealSlot.LUNCH, "A");
        addText(MONDAY, MealSlot.LUNCH, "B");
        addText(MONDAY, MealSlot.DINNER, "C");
        MealPlanEntryResponse d = addText(MONDAY, MealSlot.DINNER, "D");

        plan.update(owner, a.id(), moveTo(MONDAY, MealSlot.DINNER, 1));
        plan.update(owner, d.id(), moveTo(null, null, 0));

        assertThat(week(MONDAY)).extracting(MealPlanEntryResponse::title, MealPlanEntryResponse::sortOrder)
                .containsExactly(
                        tuple("B", 0),
                        tuple("D", 0),
                        tuple("C", 1),
                        tuple("A", 2));
    }

    @Test
    @DisplayName("copying a week fills only the meals that are still empty, without cooked or shopped marks")
    void copyWeekFillsEmptyMealsOnly() {
        Long fish = recipe("Fish", 2);
        MealPlanEntryResponse dinner = add(MONDAY, MealSlot.DINNER, fish, "3");
        addText(MONDAY, MealSlot.DINNER, "Rice");
        addText(MONDAY.plusDays(2), MealSlot.LUNCH, "Noodles");
        plan.addToShopping(owner, null, null, List.of(dinner.id()));
        LocalDate next = MONDAY.plusDays(7);
        addText(next.plusDays(2), MealSlot.LUNCH, "Already planned");

        MealPlanService.CopyResult result = plan.copyWeek(owner, MONDAY, next);

        assertThat(result).isEqualTo(new MealPlanService.CopyResult(2, 1));
        List<MealPlanEntryResponse> copied = week(next);
        assertThat(copied).extracting(MealPlanEntryResponse::title)
                .containsExactly("Fish", "Rice", "Already planned");
        assertThat(copied.get(0).planDate()).isEqualTo(next);
        assertThat(copied.get(0).servings()).isEqualByComparingTo("3");
        assertThat(copied.get(0).shoppedAt()).isNull();
        assertThatThrownBy(() -> plan.copyWeek(owner, MONDAY.plusDays(1), next))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("a week goes on the shopping list at each meal's servings, merged, and only once")
    void addsWeekToShoppingList() {
        String tomato = "tomato-" + unique();
        Long eggs = recipe("Tomato eggs", 2, ingredient(tomato, "2", "个"));
        Long soup = recipe("Tomato soup", 1, ingredient(tomato, "1", "个"));
        add(MONDAY, MealSlot.LUNCH, eggs, "4");
        add(MONDAY.plusDays(3), MealSlot.DINNER, soup, null);
        addText(MONDAY, MealSlot.DINNER, "Takeaway");

        MealPlanService.ShoppingResult first = plan.addToShopping(owner, MONDAY, MONDAY.plusDays(6), null);
        MealPlanService.ShoppingResult second = plan.addToShopping(owner, MONDAY, MONDAY.plusDays(6), null);

        assertThat(first).isEqualTo(new MealPlanService.ShoppingResult(2, 1, 1));
        assertThat(second).isEqualTo(new MealPlanService.ShoppingResult(0, 0, 0));
        assertThat(shopping.list(owner)).singleElement().satisfies(line -> {
            assertThat(line.name()).isEqualTo(tomato);
            assertThat(line.quantity()).isEqualByComparingTo("5");
            assertThat(line.sources()).extracting(ShoppingItemResponse.Source::title)
                    .containsExactly("Tomato eggs", "Tomato soup");
        });
        assertThat(week(MONDAY)).filteredOn(entry -> entry.recipeId() != null)
                .allSatisfy(entry -> assertThat(entry.shoppedAt()).isNotNull());
    }

    @Test
    @DisplayName("a logged cook marks the meal as done; deleting the recipe keeps the meal under its name")
    void cookedAndDeletedRecipes() {
        Long stew = recipe("Beef stew", 4);
        MealPlanEntryResponse entry = add(MONDAY, MealSlot.DINNER, stew, null);
        Long logId = cookLogService.create(owner, stew, new CookLogRequest(MONDAY, 5, null, null)).log().id();

        MealPlanEntryResponse cooked = plan.update(owner, entry.id(),
                new MealPlanService.EntryChanges(null, null, null, null, null, logId));
        assertThat(cooked.cookLogId()).isEqualTo(logId);
        assertThat(cooked.cookedOn()).isEqualTo(MONDAY);

        recipeService.delete(owner, stew);

        assertThat(week(MONDAY)).singleElement().satisfies(kept -> {
            assertThat(kept.recipeId()).isNull();
            assertThat(kept.title()).isEqualTo("Beef stew");
            assertThat(kept.cookLogId()).isNull();
        });
    }

    @Test
    @DisplayName("another user sees none of the plan and cannot touch, copy from or shop someone else's entries")
    void scopedToOwner() {
        Long dish = recipe("Private dish", 2);
        MealPlanEntryResponse entry = add(MONDAY, MealSlot.LUNCH, dish, null);
        Long other = newUser();

        assertThat(plan.list(other, MONDAY, MONDAY.plusDays(6))).isEmpty();
        assertThatThrownBy(() -> plan.update(other, entry.id(), moveTo(MONDAY, MealSlot.DINNER, null)))
                .isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> plan.delete(other, entry.id())).isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> plan.addToShopping(other, null, null, List.of(entry.id())))
                .isInstanceOf(NotFoundException.class);
        assertThatThrownBy(() -> plan.create(other, new MealPlanService.NewEntry(
                MONDAY, MealSlot.LUNCH, dish, null, null))).isInstanceOf(NotFoundException.class);
        assertThat(plan.copyWeek(other, MONDAY, MONDAY.plusDays(7))).isEqualTo(new MealPlanService.CopyResult(0, 0));
    }
}
