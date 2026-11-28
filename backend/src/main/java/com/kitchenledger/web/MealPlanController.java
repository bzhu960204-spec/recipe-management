package com.kitchenledger.web;

import com.kitchenledger.domain.MealSlot;
import com.kitchenledger.security.CurrentUser;
import com.kitchenledger.service.MealPlanService;
import com.kitchenledger.web.dto.MealPlanEntryResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@RestController
@RequestMapping("/api/plan")
public class MealPlanController {

    private final MealPlanService mealPlanService;

    public MealPlanController(MealPlanService mealPlanService) {
        this.mealPlanService = mealPlanService;
    }

    /** Entries between two dates, both inclusive, in day, meal and position order. */
    @GetMapping
    public List<MealPlanEntryResponse> list(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return mealPlanService.list(CurrentUser.requireId(), from, to);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public MealPlanEntryResponse create(@Valid @RequestBody CreateRequest request) {
        return mealPlanService.create(CurrentUser.requireId(), new MealPlanService.NewEntry(
                request.planDate(), request.slot(), request.recipeId(), request.title(), request.servings()));
    }

    @PatchMapping("/{id}")
    public MealPlanEntryResponse update(@PathVariable Long id, @Valid @RequestBody UpdateRequest request) {
        return mealPlanService.update(CurrentUser.requireId(), id, new MealPlanService.EntryChanges(
                request.planDate(), request.slot(), request.sortOrder(), request.servings(), request.title(),
                request.cookLogId()));
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) {
        mealPlanService.delete(CurrentUser.requireId(), id);
    }

    @PostMapping("/copy-week")
    public MealPlanService.CopyResult copyWeek(@Valid @RequestBody CopyWeekRequest request) {
        return mealPlanService.copyWeek(CurrentUser.requireId(), request.fromMonday(), request.toMonday());
    }

    /** Either {@code entryIds}, or {@code from} and {@code to} for everything in that range not yet shopped. */
    @PostMapping("/shopping")
    public MealPlanService.ShoppingResult addToShopping(@RequestBody ShoppingRequest request) {
        return mealPlanService.addToShopping(
                CurrentUser.requireId(), request.from(), request.to(), request.entryIds());
    }

    public record CreateRequest(
            @NotNull LocalDate planDate, @NotNull MealSlot slot, Long recipeId, @Size(max = 255) String title,
            @Positive BigDecimal servings) {
    }

    public record UpdateRequest(
            LocalDate planDate, MealSlot slot, @PositiveOrZero Integer sortOrder, @Positive BigDecimal servings,
            @Size(max = 255) String title, Long cookLogId) {
    }

    public record CopyWeekRequest(@NotNull LocalDate fromMonday, @NotNull LocalDate toMonday) {
    }

    public record ShoppingRequest(LocalDate from, LocalDate to, List<Long> entryIds) {
    }
}
