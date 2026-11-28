package com.kitchenledger.service.ingredient;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.Optional;

/**
 * Weight and volume units with a fixed ratio to grams or millilitres, keyed by canonical unit. Mirrors
 * the frontend's lib/units.ts so the shopping list adds amounts the same way the detail page converts
 * them. Counts ("个", "clove") and the ambiguous "勺" have no ratio and are never converted.
 */
public final class UnitConversion {

    public enum Dimension {
        WEIGHT("g", "kg"),
        VOLUME("ml", "l");

        private final String base;
        private final String large;

        Dimension(String base, String large) {
            this.base = base;
            this.large = large;
        }
    }

    private record Ratio(Dimension dimension, BigDecimal perUnit) {
    }

    private static final Map<String, Ratio> RATIOS = Map.ofEntries(
            Map.entry("mg", new Ratio(Dimension.WEIGHT, new BigDecimal("0.001"))),
            Map.entry("g", new Ratio(Dimension.WEIGHT, BigDecimal.ONE)),
            Map.entry("kg", new Ratio(Dimension.WEIGHT, new BigDecimal("1000"))),
            Map.entry("oz", new Ratio(Dimension.WEIGHT, new BigDecimal("28.35"))),
            Map.entry("lb", new Ratio(Dimension.WEIGHT, new BigDecimal("453.6"))),
            Map.entry("斤", new Ratio(Dimension.WEIGHT, new BigDecimal("500"))),
            Map.entry("两", new Ratio(Dimension.WEIGHT, new BigDecimal("50"))),
            Map.entry("ml", new Ratio(Dimension.VOLUME, BigDecimal.ONE)),
            Map.entry("l", new Ratio(Dimension.VOLUME, new BigDecimal("1000"))),
            Map.entry("tsp", new Ratio(Dimension.VOLUME, new BigDecimal("5"))),
            Map.entry("tbsp", new Ratio(Dimension.VOLUME, new BigDecimal("15"))),
            Map.entry("cup", new Ratio(Dimension.VOLUME, new BigDecimal("240"))),
            Map.entry("fl oz", new Ratio(Dimension.VOLUME, new BigDecimal("29.6"))),
            Map.entry("pint", new Ratio(Dimension.VOLUME, new BigDecimal("473"))),
            Map.entry("quart", new Ratio(Dimension.VOLUME, new BigDecimal("946"))),
            Map.entry("gallon", new Ratio(Dimension.VOLUME, new BigDecimal("3785"))));

    private UnitConversion() {
    }

    public static Optional<Dimension> dimension(String canonicalUnit) {
        return Optional.ofNullable(canonicalUnit == null ? null : RATIOS.get(canonicalUnit)).map(Ratio::dimension);
    }

    /** Amount in grams or millilitres; empty when the unit has no fixed ratio. */
    public static Optional<BigDecimal> toBase(BigDecimal quantity, String canonicalUnit) {
        Ratio ratio = canonicalUnit == null ? null : RATIOS.get(canonicalUnit);
        return ratio == null ? Optional.empty() : Optional.of(quantity.multiply(ratio.perUnit()));
    }

    /** A base amount (g or ml) in the unit a person would write: kg / l from 1000 up. */
    public static Amount fromBase(BigDecimal baseAmount, Dimension dimension) {
        if (baseAmount.compareTo(new BigDecimal("1000")) >= 0) {
            return new Amount(baseAmount.divide(new BigDecimal("1000"), 3, RoundingMode.HALF_UP).stripTrailingZeros(),
                    dimension.large);
        }
        return new Amount(baseAmount.setScale(1, RoundingMode.HALF_UP).stripTrailingZeros(), dimension.base);
    }

    /** {@code unit} is also the canonical unit, since g, kg, ml and l are their own canonical forms. */
    public record Amount(BigDecimal quantity, String unit) {
    }
}
