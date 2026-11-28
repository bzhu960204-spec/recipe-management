package com.kitchenledger.repository;

import com.kitchenledger.domain.Recipe;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

import java.util.Optional;

public interface RecipeRepository extends JpaRepository<Recipe, Long>, JpaSpecificationExecutor<Recipe> {

    /** Loads the category with each page so the list view does not issue one query per row. */
    @Override
    @EntityGraph(attributePaths = "category")
    Page<Recipe> findAll(Specification<Recipe> spec, Pageable pageable);

    Optional<Recipe> findByIdAndOwnerId(Long id, Long ownerId);

    boolean existsByIdAndOwnerId(Long id, Long ownerId);
}
