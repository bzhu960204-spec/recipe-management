package com.kitchenledger.repository;

import com.kitchenledger.domain.Recipe;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface RecipeRepository extends JpaRepository<Recipe, Long>, JpaSpecificationExecutor<Recipe> {

    /** Loads the category with each page so the list view does not issue one query per row. */
    @Override
    @EntityGraph(attributePaths = "category")
    Page<Recipe> findAll(Specification<Recipe> spec, Pageable pageable);

    Optional<Recipe> findByIdAndOwnerId(Long id, Long ownerId);

    boolean existsByIdAndOwnerId(Long id, Long ownerId);

    /** One page of summaries chosen elsewhere (ingredient matching), with categories in the same query. */
    @EntityGraph(attributePaths = "category")
    List<Recipe> findByIdIn(Collection<Long> ids);

    @Query("""
            select ri.recipe.id as recipeId, ri.name as name, ri.optional as optional
            from RecipeIngredient ri where ri.recipe.id in :recipeIds""")
    List<IngredientName> findIngredientNames(@Param("recipeIds") Collection<Long> recipeIds);

    interface IngredientName {
        Long getRecipeId();

        String getName();

        boolean isOptional();
    }

    /** Just enough of every recipe to spot an import that is already in the library. */
    @Query("select r.id as id, r.title as title, r.sourceUrl as sourceUrl from Recipe r where r.owner.id = :ownerId")
    List<RecipeIdentity> findIdentitiesByOwnerId(@Param("ownerId") Long ownerId);

    interface RecipeIdentity {
        Long getId();

        String getTitle();

        String getSourceUrl();
    }
}
