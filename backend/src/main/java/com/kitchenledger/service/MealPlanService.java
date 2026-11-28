package com.kitchenledger.service;

import com.kitchenledger.domain.CookLog;
import com.kitchenledger.domain.MealPlanEntry;
import com.kitchenledger.domain.MealSlot;
import com.kitchenledger.domain.Recipe;
import com.kitchenledger.domain.User;
import com.kitchenledger.repository.CookLogRepository;
import com.kitchenledger.repository.MealPlanEntryRepository;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.repository.UserRepository;
import com.kitchenledger.web.dto.MealPlanEntryResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/**
 * The weekly meal plan (docs/improvement/designs/meal-plan.md). Entries in one meal (date + slot) are
 * kept numbered 0..n-1 so a drag can drop a dish at any position.
 */
@Service
public class MealPlanService {

    /** A plan page shows a week; a year is plenty for anything else and keeps the query bounded. */
    private static final int MAX_RANGE_DAYS = 366;

    private static final Comparator<MealPlanEntry> IN_PLAN_ORDER = Comparator
            .comparing(MealPlanEntry::getPlanDate)
            .thenComparing(MealPlanEntry::getSlot)
            .thenComparingInt(MealPlanEntry::getSortOrder)
            .thenComparing(MealPlanEntry::getId);

    private final MealPlanEntryRepository entryRepository;
    private final RecipeRepository recipeRepository;
    private final CookLogRepository cookLogRepository;
    private final UserRepository userRepository;
    private final ShoppingListService shoppingListService;

    public MealPlanService(
            MealPlanEntryRepository entryRepository,
            RecipeRepository recipeRepository,
            CookLogRepository cookLogRepository,
            UserRepository userRepository,
            ShoppingListService shoppingListService) {
        this.entryRepository = entryRepository;
        this.recipeRepository = recipeRepository;
        this.cookLogRepository = cookLogRepository;
        this.userRepository = userRepository;
        this.shoppingListService = shoppingListService;
    }

    public record NewEntry(LocalDate planDate, MealSlot slot, Long recipeId, String title, BigDecimal servings) {
    }

    /**
     * Every field is optional; null leaves it alone. Changing {@code planDate} or {@code slot} without a
     * {@code sortOrder} puts the dish last in its new meal; {@code sortOrder} is a position in that meal.
     */
    public record EntryChanges(
            LocalDate planDate, MealSlot slot, Integer sortOrder, BigDecimal servings, String title, Long cookLogId) {
    }

    public record CopyResult(int copied, int skipped) {
    }

    /** {@code entries} is how many planned dishes were put on the list; the rest is the list's own count. */
    public record ShoppingResult(int entries, int added, int merged) {
    }

    @Transactional(readOnly = true)
    public List<MealPlanEntryResponse> list(Long ownerId, LocalDate from, LocalDate to) {
        checkRange(from, to);
        return inPlanOrder(entryRepository.findForOwnerBetween(ownerId, from, to)).stream()
                .map(MealPlanEntryResponse::from)
                .toList();
    }

    @Transactional
    public MealPlanEntryResponse create(Long ownerId, NewEntry request) {
        MealPlanEntry entry = new MealPlanEntry();
        entry.setOwner(requireUser(ownerId));
        entry.setPlanDate(request.planDate());
        entry.setSlot(request.slot());
        if (request.recipeId() != null) {
            Recipe recipe = requireRecipe(ownerId, request.recipeId());
            entry.setRecipe(recipe);
            entry.setServings(request.servings() != null ? request.servings() : recipe.getBaseServings());
        } else {
            entry.setTitle(requireTitle(request.title()));
            entry.setServings(request.servings());
        }
        entry.setSortOrder(meal(ownerId, request.planDate(), request.slot()).size());
        return MealPlanEntryResponse.from(entryRepository.save(entry));
    }

    @Transactional
    public MealPlanEntryResponse update(Long ownerId, Long entryId, EntryChanges changes) {
        MealPlanEntry entry = require(ownerId, entryId);
        boolean moved = (changes.planDate() != null && !changes.planDate().equals(entry.getPlanDate()))
                || (changes.slot() != null && changes.slot() != entry.getSlot());
        if (moved || changes.sortOrder() != null) {
            move(entry, Objects.requireNonNullElse(changes.planDate(), entry.getPlanDate()),
                    Objects.requireNonNullElse(changes.slot(), entry.getSlot()), changes.sortOrder());
        }
        if (changes.servings() != null) {
            entry.setServings(changes.servings());
        }
        if (changes.title() != null) {
            if (entry.getRecipe() != null) {
                throw new BadRequestException("Only a free-text entry can be renamed");
            }
            entry.setTitle(requireTitle(changes.title()));
        }
        if (changes.cookLogId() != null) {
            entry.setCookLog(requireLogFor(ownerId, entry, changes.cookLogId()));
        }
        return MealPlanEntryResponse.from(entry);
    }

    @Transactional
    public void delete(Long ownerId, Long entryId) {
        MealPlanEntry entry = require(ownerId, entryId);
        entryRepository.delete(entry);
        entryRepository.flush();
        renumber(meal(ownerId, entry.getPlanDate(), entry.getSlot()));
    }

    /**
     * Copies one week onto another, meal by meal. A meal that already has something planned in the target
     * week is left alone, so copying never doubles up or overwrites. Cooked and shopped marks stay behind.
     */
    @Transactional
    public CopyResult copyWeek(Long ownerId, LocalDate fromMonday, LocalDate toMonday) {
        if (fromMonday.getDayOfWeek() != DayOfWeek.MONDAY || toMonday.getDayOfWeek() != DayOfWeek.MONDAY) {
            throw new BadRequestException("Weeks start on a Monday");
        }
        if (fromMonday.equals(toMonday)) {
            throw new BadRequestException("Pick a different week to copy to");
        }
        long shift = ChronoUnit.DAYS.between(fromMonday, toMonday);
        Set<String> taken = new HashSet<>();
        for (MealPlanEntry existing : entryRepository.findForOwnerBetween(ownerId, toMonday, toMonday.plusDays(6))) {
            taken.add(cell(existing.getPlanDate(), existing.getSlot()));
        }

        User owner = requireUser(ownerId);
        int copied = 0;
        int skipped = 0;
        for (MealPlanEntry source : inPlanOrder(
                entryRepository.findForOwnerBetween(ownerId, fromMonday, fromMonday.plusDays(6)))) {
            LocalDate date = source.getPlanDate().plusDays(shift);
            if (taken.contains(cell(date, source.getSlot()))) {
                skipped++;
                continue;
            }
            MealPlanEntry copy = new MealPlanEntry();
            copy.setOwner(owner);
            copy.setPlanDate(date);
            copy.setSlot(source.getSlot());
            copy.setRecipe(source.getRecipe());
            copy.setTitle(source.getTitle());
            copy.setServings(source.getServings());
            copy.setSortOrder(source.getSortOrder());
            entryRepository.save(copy);
            copied++;
        }
        return new CopyResult(copied, skipped);
    }

    /**
     * Puts the planned recipes' ingredients on the shopping list, each at its own servings, through the
     * list's usual merging. With {@code entryIds} exactly those entries are added (again, if already
     * shopped); otherwise every entry in the range that has not been shopped yet. Free text is skipped.
     */
    @Transactional
    public ShoppingResult addToShopping(Long ownerId, LocalDate from, LocalDate to, Collection<Long> entryIds) {
        List<MealPlanEntry> entries;
        if (entryIds != null && !entryIds.isEmpty()) {
            Set<Long> wanted = Set.copyOf(entryIds);
            entries = entryRepository.findByIdInAndOwnerId(wanted, ownerId);
            if (entries.size() != wanted.size()) {
                throw new NotFoundException("Meal plan entry not found");
            }
        } else {
            if (from == null || to == null) {
                throw new BadRequestException("Give either entryIds or a from and to date");
            }
            checkRange(from, to);
            entries = entryRepository.findForOwnerBetween(ownerId, from, to).stream()
                    .filter(entry -> entry.getShoppedAt() == null)
                    .toList();
        }

        User owner = requireUser(ownerId);
        Instant now = Instant.now();
        ShoppingListService.AddResult total = new ShoppingListService.AddResult(0, 0);
        int count = 0;
        for (MealPlanEntry entry : inPlanOrder(entries)) {
            if (entry.getRecipe() == null) {
                continue;
            }
            total = total.plus(shoppingListService.addRecipe(owner, entry.getRecipe(), entry.getServings(), null));
            entry.setShoppedAt(now);
            count++;
        }
        return new ShoppingResult(count, total.added(), total.merged());
    }

    private void move(MealPlanEntry entry, LocalDate date, MealSlot slot, Integer position) {
        Long ownerId = entry.getOwner().getId();
        boolean sameMeal = date.equals(entry.getPlanDate()) && slot == entry.getSlot();
        if (!sameMeal) {
            List<MealPlanEntry> left = new ArrayList<>(meal(ownerId, entry.getPlanDate(), entry.getSlot()));
            left.removeIf(other -> other.getId().equals(entry.getId()));
            renumber(left);
        }
        List<MealPlanEntry> target = new ArrayList<>(meal(ownerId, date, slot));
        target.removeIf(other -> other.getId().equals(entry.getId()));
        int index = position == null ? target.size() : Math.max(0, Math.min(position, target.size()));
        target.add(index, entry);
        entry.setPlanDate(date);
        entry.setSlot(slot);
        renumber(target);
    }

    private static void renumber(List<MealPlanEntry> entries) {
        for (int i = 0; i < entries.size(); i++) {
            entries.get(i).setSortOrder(i);
        }
    }

    private List<MealPlanEntry> meal(Long ownerId, LocalDate date, MealSlot slot) {
        return entryRepository.findByOwnerIdAndPlanDateAndSlotOrderBySortOrderAscIdAsc(ownerId, date, slot);
    }

    private static List<MealPlanEntry> inPlanOrder(List<MealPlanEntry> entries) {
        return entries.stream().sorted(IN_PLAN_ORDER).toList();
    }

    private static String cell(LocalDate date, MealSlot slot) {
        return date + "/" + slot;
    }

    private static void checkRange(LocalDate from, LocalDate to) {
        if (from.isAfter(to)) {
            throw new BadRequestException("'from' must not be after 'to'");
        }
        if (ChronoUnit.DAYS.between(from, to) > MAX_RANGE_DAYS) {
            throw new BadRequestException("Ask for at most " + MAX_RANGE_DAYS + " days at a time");
        }
    }

    private static String requireTitle(String title) {
        if (title == null || title.isBlank()) {
            throw new BadRequestException("Pick a recipe or type what is on the menu");
        }
        return title.trim();
    }

    /** The log has to be the caller's and for the same recipe as the planned dish. */
    private CookLog requireLogFor(Long ownerId, MealPlanEntry entry, Long logId) {
        if (entry.getRecipe() == null) {
            throw new BadRequestException("Only a planned recipe can be logged as cooked");
        }
        return cookLogRepository.findByIdAndRecipeId(logId, entry.getRecipe().getId())
                .filter(log -> log.getRecipe().getOwner().getId().equals(ownerId))
                .orElseThrow(() -> new NotFoundException("Cooking log not found"));
    }

    private MealPlanEntry require(Long ownerId, Long entryId) {
        return entryRepository.findByIdAndOwnerId(entryId, ownerId)
                .orElseThrow(() -> new NotFoundException("Meal plan entry not found"));
    }

    private Recipe requireRecipe(Long ownerId, Long recipeId) {
        return recipeRepository.findByIdAndOwnerId(recipeId, ownerId)
                .orElseThrow(() -> new NotFoundException("Recipe not found"));
    }

    private User requireUser(Long ownerId) {
        return userRepository.findById(ownerId).orElseThrow(() -> new NotFoundException("User not found"));
    }
}
