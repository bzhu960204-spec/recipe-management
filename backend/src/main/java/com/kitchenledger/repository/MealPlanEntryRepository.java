package com.kitchenledger.repository;

import com.kitchenledger.domain.MealPlanEntry;
import com.kitchenledger.domain.MealSlot;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface MealPlanEntryRepository extends JpaRepository<MealPlanEntry, Long> {

    @Query("""
            select e from MealPlanEntry e left join fetch e.recipe left join fetch e.cookLog
            where e.owner.id = :ownerId and e.planDate between :from and :to
            order by e.planDate asc, e.sortOrder asc, e.id asc""")
    List<MealPlanEntry> findForOwnerBetween(
            @Param("ownerId") Long ownerId, @Param("from") LocalDate from, @Param("to") LocalDate to);

    Optional<MealPlanEntry> findByIdAndOwnerId(Long id, Long ownerId);

    List<MealPlanEntry> findByIdInAndOwnerId(Collection<Long> ids, Long ownerId);

    List<MealPlanEntry> findByOwnerIdAndPlanDateAndSlotOrderBySortOrderAscIdAsc(
            Long ownerId, LocalDate planDate, MealSlot slot);

    /** Run before a recipe is deleted: the database then nulls recipe_id, and the title is what remains. */
    @Modifying(flushAutomatically = true)
    @Query("update MealPlanEntry e set e.title = :title where e.recipe.id = :recipeId")
    int keepTitle(@Param("recipeId") Long recipeId, @Param("title") String title);
}
