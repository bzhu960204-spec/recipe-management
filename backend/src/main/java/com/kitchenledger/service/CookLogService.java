package com.kitchenledger.service;

import com.kitchenledger.domain.CookLog;
import com.kitchenledger.domain.Recipe;
import com.kitchenledger.repository.CookLogRepository;
import com.kitchenledger.repository.RecipeRepository;
import com.kitchenledger.web.dto.CookLogRequest;
import com.kitchenledger.web.dto.CookLogResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

/**
 * Cooking log. Every call resolves the recipe through its owner first, so another user's recipe
 * (and its logs) is a plain 404.
 */
@Service
public class CookLogService {

    /** Wide enough for any "all time" stats query, narrow enough to stay a sane SQL date. */
    private static final int MAX_RANGE_YEARS = 100;

    private final CookLogRepository cookLogRepository;
    private final RecipeRepository recipeRepository;
    private final ImageStorageService imageStorage;

    public CookLogService(
            CookLogRepository cookLogRepository, RecipeRepository recipeRepository, ImageStorageService imageStorage) {
        this.cookLogRepository = cookLogRepository;
        this.recipeRepository = recipeRepository;
        this.imageStorage = imageStorage;
    }

    @Transactional(readOnly = true)
    public List<CookLogResponse> list(Long ownerId, Long recipeId) {
        requireRecipe(ownerId, recipeId);
        return cookLogRepository.findByRecipeIdOrderByCookedOnDescIdDesc(recipeId).stream()
                .map(CookLogResponse::from)
                .toList();
    }

    /** Cooking something takes it off the "want to cook" list; the response says so, for an undo. */
    @Transactional
    public CookLogResponse.Created create(Long ownerId, Long recipeId, CookLogRequest request) {
        Recipe recipe = requireRecipe(ownerId, recipeId);
        CookLog log = new CookLog();
        log.setRecipe(recipe);
        apply(log, request);
        CookLog saved = cookLogRepository.save(log);

        boolean removed = recipe.isWantToCook();
        recipe.setWantToCook(false);
        return new CookLogResponse.Created(CookLogResponse.from(saved), removed);
    }

    @Transactional
    public CookLogResponse update(Long ownerId, Long recipeId, Long logId, CookLogRequest request) {
        CookLog log = requireLog(ownerId, recipeId, logId);
        apply(log, request);
        return CookLogResponse.from(log);
    }

    @Transactional
    public void delete(Long ownerId, Long recipeId, Long logId) {
        CookLog log = requireLog(ownerId, recipeId, logId);
        cookLogRepository.delete(log);
        imageStorage.deleteAfterCommit(log.getImageKey());
    }

    /** {@code imageKey} null removes the photo. The replaced file is deleted once the change commits. */
    @Transactional
    public CookLogResponse setImageKey(Long ownerId, Long recipeId, Long logId, String imageKey) {
        CookLog log = requireLog(ownerId, recipeId, logId);
        String previous = log.getImageKey();
        log.setImageKey(imageKey);
        if (previous != null && !previous.equals(imageKey)) {
            imageStorage.deleteAfterCommit(previous);
        }
        return CookLogResponse.from(log);
    }

    /** Confirms the log exists and is the caller's before an upload is written to disk. */
    @Transactional(readOnly = true)
    public void requireAccess(Long ownerId, Long recipeId, Long logId) {
        requireLog(ownerId, recipeId, logId);
    }

    @Transactional(readOnly = true)
    public List<CookLogResponse.Entry> between(Long ownerId, LocalDate from, LocalDate to) {
        LocalDate end = to == null ? LocalDate.now() : to;
        LocalDate start = from == null ? end.minusYears(MAX_RANGE_YEARS) : from;
        if (start.isAfter(end)) {
            throw new BadRequestException("'from' must not be after 'to'");
        }
        return cookLogRepository.findByOwnerBetween(ownerId, start, end).stream()
                .map(CookLogResponse.Entry::from)
                .toList();
    }

    private void apply(CookLog log, CookLogRequest request) {
        log.setCookedOn(request.cookedOn());
        log.setRating(request.rating());
        log.setServings(request.servings());
        log.setNotes(request.notes() == null || request.notes().isBlank() ? null : request.notes().trim());
    }

    private Recipe requireRecipe(Long ownerId, Long recipeId) {
        return recipeRepository.findByIdAndOwnerId(recipeId, ownerId)
                .orElseThrow(() -> new NotFoundException("Recipe not found"));
    }

    private CookLog requireLog(Long ownerId, Long recipeId, Long logId) {
        requireRecipe(ownerId, recipeId);
        return cookLogRepository.findByIdAndRecipeId(logId, recipeId)
                .orElseThrow(() -> new NotFoundException("Cooking log not found"));
    }
}
