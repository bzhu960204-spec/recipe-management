package com.kitchenledger.web;

import com.kitchenledger.security.CurrentUser;
import com.kitchenledger.service.ShoppingListService;
import com.kitchenledger.web.dto.ShoppingItemResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.util.List;

@RestController
@RequestMapping("/api/shopping")
public class ShoppingController {

    private final ShoppingListService shoppingListService;

    public ShoppingController(ShoppingListService shoppingListService) {
        this.shoppingListService = shoppingListService;
    }

    @GetMapping
    public List<ShoppingItemResponse> list() {
        return shoppingListService.list(CurrentUser.requireId());
    }

    /** Adds a recipe's ingredients at the given servings; {@code ingredientIds} omitted means all non-optional. */
    @PostMapping("/recipes/{recipeId}")
    public ShoppingListService.AddResult addRecipe(
            @PathVariable Long recipeId, @Valid @RequestBody AddRecipeRequest request) {
        return shoppingListService.addRecipe(
                CurrentUser.requireId(), recipeId, request.servings(), request.ingredientIds());
    }

    @PostMapping("/items")
    @ResponseStatus(HttpStatus.CREATED)
    public ShoppingItemResponse addText(@Valid @RequestBody AddTextRequest request) {
        return shoppingListService.addText(CurrentUser.requireId(), request.text());
    }

    @PatchMapping("/items/{id}")
    public ShoppingItemResponse update(@PathVariable Long id, @Valid @RequestBody UpdateItemRequest request) {
        return shoppingListService.update(
                CurrentUser.requireId(), id, request.name(), request.quantity(), request.unit(), request.checked());
    }

    @DeleteMapping("/items/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        shoppingListService.delete(CurrentUser.requireId(), id);
    }

    @PostMapping("/clear")
    public ClearResponse clear(@Valid @RequestBody ClearRequest request) {
        return new ClearResponse(
                shoppingListService.clear(CurrentUser.requireId(), request.scope() == ClearScope.ALL));
    }

    public record AddRecipeRequest(@Positive BigDecimal servings, List<Long> ingredientIds) {
    }

    public record AddTextRequest(@NotNull @Size(max = 255) String text) {
    }

    public record UpdateItemRequest(
            @Size(max = 255) String name, @PositiveOrZero BigDecimal quantity, @Size(max = 48) String unit,
            Boolean checked) {
    }

    public enum ClearScope {
        CHECKED,
        ALL
    }

    public record ClearRequest(@NotNull ClearScope scope) {
    }

    public record ClearResponse(int removed) {
    }
}
