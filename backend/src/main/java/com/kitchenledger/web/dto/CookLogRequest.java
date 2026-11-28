package com.kitchenledger.web.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Positive;

import java.math.BigDecimal;
import java.time.LocalDate;

public record CookLogRequest(
        @NotNull @PastOrPresent LocalDate cookedOn,
        @Min(1) @Max(5) Integer rating,
        @Positive BigDecimal servings,
        String notes) {
}
