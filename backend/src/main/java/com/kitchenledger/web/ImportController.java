package com.kitchenledger.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.kitchenledger.security.CurrentUser;
import com.kitchenledger.service.ImportDuplicateFinder;
import com.kitchenledger.service.ImportService;
import com.kitchenledger.service.RecipeService;
import com.kitchenledger.web.dto.ImportCommitRequest;
import com.kitchenledger.web.dto.ImportCommitResponse;
import com.kitchenledger.web.dto.ImportPreviewResponse;
import com.kitchenledger.web.error.BadRequestException;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

@RestController
@RequestMapping("/api/import")
public class ImportController {

    private final ImportService importService;
    private final ImportDuplicateFinder duplicateFinder;
    private final RecipeService recipeService;

    public ImportController(
            ImportService importService, ImportDuplicateFinder duplicateFinder, RecipeService recipeService) {
        this.importService = importService;
        this.duplicateFinder = duplicateFinder;
        this.recipeService = recipeService;
    }

    /** Dry run: parses and reports problems and likely duplicates without writing anything. */
    @PostMapping("/preview")
    public ImportPreviewResponse preview(@RequestBody JsonNode payload) {
        return duplicateFinder.annotate(CurrentUser.requireId(), importService.preview(payload));
    }

    @PostMapping("/preview/file")
    public ImportPreviewResponse previewFile(@RequestPart("file") MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Choose a .json file first");
        }
        String text;
        try {
            text = new String(file.getBytes(), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new BadRequestException("Could not read the uploaded file");
        }
        return duplicateFinder.annotate(CurrentUser.requireId(), importService.preview(importService.readJson(text)));
    }

    @PostMapping("/commit")
    public ImportCommitResponse commit(@Valid @RequestBody ImportCommitRequest request) {
        return recipeService.commitImport(CurrentUser.requireId(), request.items());
    }
}
