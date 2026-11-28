package com.kitchenledger.repository;

import com.kitchenledger.domain.CookLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface CookLogRepository extends JpaRepository<CookLog, Long> {

    List<CookLog> findByRecipeIdOrderByCookedOnDescIdDesc(Long recipeId);

    Optional<CookLog> findByIdAndRecipeId(Long id, Long recipeId);

    @Query("select c.imageKey from CookLog c where c.recipe.id = :recipeId and c.imageKey is not null")
    List<String> findImageKeysByRecipeId(@Param("recipeId") Long recipeId);

    @Query("""
            select c from CookLog c join fetch c.recipe r left join fetch r.category
            where r.owner.id = :ownerId and c.cookedOn between :from and :to
            order by c.cookedOn desc, c.id desc""")
    List<CookLog> findByOwnerBetween(
            @Param("ownerId") Long ownerId, @Param("from") LocalDate from, @Param("to") LocalDate to);
}
