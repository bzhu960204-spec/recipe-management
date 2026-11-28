package com.kitchenledger.service;

import com.kitchenledger.domain.Recipe;
import com.kitchenledger.domain.RecipeIngredient;
import com.kitchenledger.domain.ShoppingItem;
import com.kitchenledger.domain.User;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.repository.SearchText;
import com.kitchenledger.repository.ShoppingItemRepository;
import com.kitchenledger.repository.UserRepository;
import com.kitchenledger.service.ingredient.IngredientParser;
import com.kitchenledger.service.ingredient.ParsedIngredient;
import com.kitchenledger.service.ingredient.UnitConversion;
import com.kitchenledger.service.ingredient.UnitNormalizer;
import com.kitchenledger.web.dto.ShoppingItemResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

/**
 * The shopping list (docs/improvement/designs/shopping-list.md). Lines with the same normalised name
 * merge when their units allow it; bought (checked) lines never merge, so "bought 2" and "still need 3"
 * stay apart.
 */
@Service
public class ShoppingListService {

    private final ShoppingItemRepository itemRepository;
    private final RecipeRepository recipeRepository;
    private final UserRepository userRepository;
    private final IngredientParser ingredientParser;

    public ShoppingListService(
            ShoppingItemRepository itemRepository,
            RecipeRepository recipeRepository,
            UserRepository userRepository,
            IngredientParser ingredientParser) {
        this.itemRepository = itemRepository;
        this.recipeRepository = recipeRepository;
        this.userRepository = userRepository;
        this.ingredientParser = ingredientParser;
    }

    public record AddResult(int added, int merged) {

        AddResult plus(AddResult other) {
            return new AddResult(added + other.added, merged + other.merged);
        }
    }

    @Transactional(readOnly = true)
    public List<ShoppingItemResponse> list(Long ownerId) {
        return itemRepository.findForOwner(ownerId).stream().map(ShoppingItemResponse::from).toList();
    }

    /**
     * Adds a recipe's ingredients at {@code servings} (the recipe's own amounts when null or when the
     * recipe has no base servings). {@code ingredientIds} null means every non-optional ingredient.
     */
    @Transactional
    public AddResult addRecipe(Long ownerId, Long recipeId, BigDecimal servings, Collection<Long> ingredientIds) {
        Recipe recipe = recipeRepository.findByIdAndOwnerId(recipeId, ownerId)
                .orElseThrow(() -> new NotFoundException("Recipe not found"));
        return addRecipe(recipe.getOwner(), recipe, servings, ingredientIds);
    }

    /** Shared with meal planning, which adds many recipes in one transaction. */
    AddResult addRecipe(User owner, Recipe recipe, BigDecimal servings, Collection<Long> ingredientIds) {
        Set<Long> chosen = ingredientIds == null ? null : Set.copyOf(ingredientIds);
        BigDecimal factor = scaleFactor(recipe.getBaseServings(), servings);
        AddResult result = new AddResult(0, 0);
        for (RecipeIngredient ingredient : recipe.getIngredients()) {
            boolean wanted = chosen == null ? !ingredient.isOptional() : chosen.contains(ingredient.getId());
            if (!wanted) {
                continue;
            }
            BigDecimal amount = ingredient.getQuantityMax() != null
                    ? ingredient.getQuantityMax()
                    : ingredient.getQuantityMin();
            if (amount != null && ingredient.isScalable()) {
                amount = amount.multiply(factor, MathContext.DECIMAL64);
            }
            result = result.plus(addLine(owner, ingredient.getName(), amount, ingredient.getUnit(),
                    ingredient.getCanonicalUnit(), null, recipe).asResult());
        }
        return result;
    }

    /** A line typed by hand, e.g. "2 tomatoes" or "牛奶 1 l", parsed like an ingredient line. */
    @Transactional
    public ShoppingItemResponse addText(Long ownerId, String text) {
        if (text == null || text.isBlank()) {
            throw new BadRequestException("Type something to add");
        }
        User owner = userRepository.findById(ownerId).orElseThrow(() -> new NotFoundException("User not found"));
        ParsedIngredient parsed = ingredientParser.parse(text.trim());
        String name = parsed.name() == null || parsed.name().isBlank() ? text.trim() : parsed.name();
        BigDecimal amount = parsed.quantityMax() != null ? parsed.quantityMax() : parsed.quantityMin();
        return ShoppingItemResponse.from(
                addLine(owner, name, amount, parsed.unit(), parsed.canonicalUnit(), parsed.note(), null).item());
    }

    /** {@code checked} null leaves it as it is; the other fields always replace what is there. */
    @Transactional
    public ShoppingItemResponse update(
            Long ownerId, Long itemId, String name, BigDecimal quantity, String unit, Boolean checked) {
        ShoppingItem item = require(ownerId, itemId);
        if (name != null) {
            if (name.isBlank()) {
                throw new BadRequestException("A name is required");
            }
            item.setName(name.trim());
            item.setNameKey(SearchText.normalize(name));
        }
        item.setQuantity(quantity);
        item.setUnit(unit == null || unit.isBlank() ? null : unit.trim());
        item.setCanonicalUnit(UnitNormalizer.canonical(unit).orElse(null));
        if (checked != null) {
            item.setChecked(checked);
        }
        return ShoppingItemResponse.from(item);
    }

    @Transactional
    public void delete(Long ownerId, Long itemId) {
        itemRepository.delete(require(ownerId, itemId));
    }

    /** Removes the bought lines, or with {@code all} every line. Returns how many were removed. */
    @Transactional
    public int clear(Long ownerId, boolean all) {
        return itemRepository.clear(ownerId, all);
    }

    private record Line(ShoppingItem item, boolean merged) {

        AddResult asResult() {
            return merged ? new AddResult(0, 1) : new AddResult(1, 0);
        }
    }

    private Line addLine(
            User owner, String name, BigDecimal quantity, String unit, String canonical, String note, Recipe source) {
        String key = SearchText.normalize(name);
        String canonicalUnit = canonical != null ? canonical : UnitNormalizer.canonical(unit).orElse(null);
        for (ShoppingItem existing : itemRepository.findByOwnerIdAndNameKeyAndCheckedFalseOrderByIdAsc(
                owner.getId(), key)) {
            if (merge(existing, quantity, unit, canonicalUnit)) {
                if (source != null) {
                    existing.getSources().add(source);
                }
                return new Line(existing, true);
            }
        }

        ShoppingItem item = new ShoppingItem();
        item.setOwner(owner);
        item.setName(name.trim());
        item.setNameKey(key);
        item.setQuantity(quantity);
        item.setUnit(unit == null || unit.isBlank() ? null : unit.trim());
        item.setCanonicalUnit(canonicalUnit);
        item.setNote(note);
        item.setSortOrder(itemRepository.maxSortOrder(owner.getId()) + 1);
        if (source != null) {
            item.getSources().add(source);
        }
        itemRepository.save(item);
        return new Line(item, false);
    }

    /**
     * Folds an amount into an existing line when that makes sense. A line without an amount ("salt, to
     * taste") absorbs anything with the same name; same units add up; weights and volumes convert.
     */
    static boolean merge(ShoppingItem existing, BigDecimal quantity, String unit, String canonicalUnit) {
        if (quantity == null) {
            return true;
        }
        if (existing.getQuantity() == null) {
            existing.setQuantity(quantity);
            existing.setUnit(unit);
            existing.setCanonicalUnit(canonicalUnit);
            return true;
        }
        if (sameUnit(existing, unit, canonicalUnit)) {
            existing.setQuantity(existing.getQuantity().add(quantity));
            return true;
        }
        Optional<UnitConversion.Dimension> dimension = UnitConversion.dimension(canonicalUnit);
        if (dimension.isEmpty() || !dimension.equals(UnitConversion.dimension(existing.getCanonicalUnit()))) {
            return false;
        }
        BigDecimal total = UnitConversion.toBase(existing.getQuantity(), existing.getCanonicalUnit()).orElseThrow()
                .add(UnitConversion.toBase(quantity, canonicalUnit).orElseThrow());
        UnitConversion.Amount amount = UnitConversion.fromBase(total, dimension.get());
        existing.setQuantity(amount.quantity());
        existing.setUnit(amount.unit());
        existing.setCanonicalUnit(amount.unit());
        return true;
    }

    private static boolean sameUnit(ShoppingItem existing, String unit, String canonicalUnit) {
        if (existing.getCanonicalUnit() != null || canonicalUnit != null) {
            return Objects.equals(existing.getCanonicalUnit(), canonicalUnit);
        }
        String left = existing.getUnit() == null ? "" : existing.getUnit().trim();
        String right = unit == null ? "" : unit.trim();
        return left.equalsIgnoreCase(right);
    }

    private static BigDecimal scaleFactor(BigDecimal baseServings, BigDecimal servings) {
        if (baseServings == null || servings == null || baseServings.signum() <= 0 || servings.signum() <= 0) {
            return BigDecimal.ONE;
        }
        return servings.divide(baseServings, MathContext.DECIMAL64);
    }

    private ShoppingItem require(Long ownerId, Long itemId) {
        return itemRepository.findByIdAndOwnerId(itemId, ownerId)
                .orElseThrow(() -> new NotFoundException("Shopping list item not found"));
    }
}
