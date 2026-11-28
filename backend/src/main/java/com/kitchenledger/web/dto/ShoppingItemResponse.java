package com.kitchenledger.web.dto;

import com.kitchenledger.domain.Recipe;
import com.kitchenledger.domain.ShoppingItem;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.List;

public record ShoppingItemResponse(
        Long id,
        String name,
        BigDecimal quantity,
        String unit,
        boolean checked,
        String note,
        List<Source> sources) {

    public record Source(Long id, String title) {
    }

    public static ShoppingItemResponse from(ShoppingItem item) {
        return new ShoppingItemResponse(
                item.getId(),
                item.getName(),
                item.getQuantity() == null ? null : item.getQuantity().stripTrailingZeros(),
                item.getUnit(),
                item.isChecked(),
                item.getNote(),
                item.getSources().stream()
                        .sorted(Comparator.comparing(Recipe::getId))
                        .map(recipe -> new Source(recipe.getId(), recipe.getTitle()))
                        .toList());
    }
}
