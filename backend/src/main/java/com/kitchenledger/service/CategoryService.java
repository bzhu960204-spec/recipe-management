package com.kitchenledger.service;

import com.kitchenledger.domain.Category;
import com.kitchenledger.domain.User;
import com.kitchenledger.repository.CategoryRepository;
import com.kitchenledger.repository.UserRepository;
import com.kitchenledger.web.dto.CategoryResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class CategoryService {

    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final ImageStorageService imageStorage;

    public CategoryService(
            CategoryRepository categoryRepository, UserRepository userRepository, ImageStorageService imageStorage) {
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.imageStorage = imageStorage;
    }

    @Transactional(readOnly = true)
    public List<CategoryResponse> list(Long ownerId) {
        Map<Long, Long> counts = categoryRepository.countRecipesByCategory(ownerId).stream()
                .collect(Collectors.toMap(
                        CategoryRepository.CategoryCount::getCategoryId,
                        CategoryRepository.CategoryCount::getRecipeCount));

        return categoryRepository.findByOwnerIdOrderBySortOrderAscNameAsc(ownerId).stream()
                .map(category -> CategoryResponse.from(category, counts.getOrDefault(category.getId(), 0L)))
                .toList();
    }

    @Transactional
    public CategoryResponse update(Long ownerId, Long categoryId, String name, String colorToken, String coverImageKey) {
        Category category = categoryRepository.findByIdAndOwnerId(categoryId, ownerId)
                .orElseThrow(() -> new NotFoundException("Category not found"));

        if (name != null && !name.isBlank()) {
            String slug = Slugs.of(name);
            categoryRepository.findByOwnerIdAndSlug(ownerId, slug)
                    .filter(existing -> !existing.getId().equals(categoryId))
                    .ifPresent(existing -> {
                        throw new BadRequestException("Another category already uses that name");
                    });
            category.setName(name.trim());
            category.setSlug(slug);
        }
        if (colorToken != null) {
            category.setColorToken(colorToken.isBlank() ? null : colorToken);
        }
        if (coverImageKey != null) {
            String previous = category.getCoverImageKey();
            category.setCoverImageKey(coverImageKey.isBlank() ? null : coverImageKey);
            if (previous != null && !previous.equals(category.getCoverImageKey())) {
                imageStorage.deleteAfterCommit(previous);
            }
        }
        return CategoryResponse.from(category, 0L);
    }

    @Transactional
    public void delete(Long ownerId, Long categoryId) {
        Category category = categoryRepository.findByIdAndOwnerId(categoryId, ownerId)
                .orElseThrow(() -> new NotFoundException("Category not found"));
        categoryRepository.delete(category);
        imageStorage.deleteAfterCommit(category.getCoverImageKey());
    }

    /** Writes {@code sort_order} in the given order. The list must name every one of the owner's categories. */
    @Transactional
    public List<CategoryResponse> reorder(Long ownerId, List<Long> orderedIds) {
        List<Category> categories = categoryRepository.findByOwnerIdOrderBySortOrderAscNameAsc(ownerId);
        Map<Long, Category> byId = categories.stream().collect(Collectors.toMap(Category::getId, c -> c));
        if (orderedIds.size() != categories.size() || !byId.keySet().equals(Set.copyOf(orderedIds))) {
            throw new BadRequestException("The order must list each of your categories exactly once");
        }
        for (int index = 0; index < orderedIds.size(); index++) {
            byId.get(orderedIds.get(index)).setSortOrder(index);
        }
        categoryRepository.flush();
        return list(ownerId);
    }

    /**
     * Moves every recipe from {@code sourceId} into {@code targetId} and deletes the source, all in one
     * transaction. The target keeps its own cover; it inherits the source's only when it has none.
     */
    @Transactional
    public CategoryResponse merge(Long ownerId, Long sourceId, Long targetId) {
        if (sourceId.equals(targetId)) {
            throw new BadRequestException("Choose a different category to merge into");
        }
        Category source = categoryRepository.findByIdAndOwnerId(sourceId, ownerId)
                .orElseThrow(() -> new NotFoundException("Category not found"));
        Category target = categoryRepository.findByIdAndOwnerId(targetId, ownerId)
                .orElseThrow(() -> new NotFoundException("Category not found"));

        categoryRepository.moveRecipes(source, target);
        String sourceCover = source.getCoverImageKey();
        if (target.getCoverImageKey() == null && sourceCover != null) {
            target.setCoverImageKey(sourceCover);
        } else {
            imageStorage.deleteAfterCommit(sourceCover);
        }
        categoryRepository.delete(source);
        categoryRepository.flush();

        long count = categoryRepository.countRecipesByCategory(ownerId).stream()
                .filter(row -> row.getCategoryId().equals(targetId))
                .mapToLong(CategoryRepository.CategoryCount::getRecipeCount)
                .findFirst().orElse(0L);
        return CategoryResponse.from(target, count);
    }

    /**
     * Resolves a single category name to this owner's category, creating it if it does not exist yet.
     * A blank or null name means "uncategorised" and returns {@code null}.
     */
    @Transactional
    public Category resolveOrCreate(Long ownerId, String name) {
        if (name == null || name.isBlank()) {
            return null;
        }

        String trimmed = name.trim();
        String slug = Slugs.of(trimmed);
        return categoryRepository.findByOwnerIdAndSlug(ownerId, slug)
                // A slug computed under older rules (e.g. "item" for any Chinese name) would otherwise
                // miss here and silently create a second category with the same name.
                .or(() -> categoryRepository.findFirstByOwnerIdAndNameIgnoreCaseOrderByIdAsc(ownerId, trimmed))
                .orElseGet(() -> {
                    User owner = userRepository.findById(ownerId)
                            .orElseThrow(() -> new NotFoundException("User not found"));
                    Category category = new Category();
                    category.setOwner(owner);
                    category.setName(trimmed);
                    category.setSlug(slug);
                    // New categories go after any the user has arranged by hand.
                    category.setSortOrder(categoryRepository.maxSortOrder(ownerId) + 1);
                    return categoryRepository.save(category);
                });
    }
}
