package com.kitchenledger.web;

import com.kitchenledger.security.CurrentUser;
import com.kitchenledger.service.CookLogService;
import com.kitchenledger.service.ImageStorageService;
import com.kitchenledger.web.dto.CookLogRequest;
import com.kitchenledger.web.dto.CookLogResponse;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;

@RestController
public class CookLogController {

    private final CookLogService cookLogService;
    private final ImageStorageService imageStorage;

    public CookLogController(CookLogService cookLogService, ImageStorageService imageStorage) {
        this.cookLogService = cookLogService;
        this.imageStorage = imageStorage;
    }

    @GetMapping("/api/recipes/{recipeId}/cooks")
    public List<CookLogResponse> list(@PathVariable Long recipeId) {
        return cookLogService.list(CurrentUser.requireId(), recipeId);
    }

    @PostMapping("/api/recipes/{recipeId}/cooks")
    @ResponseStatus(HttpStatus.CREATED)
    public CookLogResponse.Created create(@PathVariable Long recipeId, @Valid @RequestBody CookLogRequest request) {
        return cookLogService.create(CurrentUser.requireId(), recipeId, request);
    }

    @PutMapping("/api/recipes/{recipeId}/cooks/{logId}")
    public CookLogResponse update(
            @PathVariable Long recipeId, @PathVariable Long logId, @Valid @RequestBody CookLogRequest request) {
        return cookLogService.update(CurrentUser.requireId(), recipeId, logId, request);
    }

    @DeleteMapping("/api/recipes/{recipeId}/cooks/{logId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long recipeId, @PathVariable Long logId) {
        cookLogService.delete(CurrentUser.requireId(), recipeId, logId);
    }

    @PostMapping("/api/recipes/{recipeId}/cooks/{logId}/image")
    public CookLogResponse uploadImage(
            @PathVariable Long recipeId, @PathVariable Long logId, @RequestPart("file") MultipartFile file) {
        Long ownerId = CurrentUser.requireId();
        // Confirm ownership before writing anything to disk.
        cookLogService.requireAccess(ownerId, recipeId, logId);
        return cookLogService.setImageKey(ownerId, recipeId, logId, imageStorage.store(file));
    }

    @DeleteMapping("/api/recipes/{recipeId}/cooks/{logId}/image")
    public CookLogResponse removeImage(@PathVariable Long recipeId, @PathVariable Long logId) {
        return cookLogService.setImageKey(CurrentUser.requireId(), recipeId, logId, null);
    }

    /** Every log in a date range (both ends inclusive, default: everything up to today), newest first. */
    @GetMapping("/api/cooks")
    public List<CookLogResponse.Entry> between(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return cookLogService.between(CurrentUser.requireId(), from, to);
    }
}
