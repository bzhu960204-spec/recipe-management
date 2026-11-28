package com.kitchenledger.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.kitchenledger.security.CurrentUser;
import com.kitchenledger.service.ImportDuplicateFinder;
import com.kitchenledger.service.ImportExtractService;
import com.kitchenledger.service.ImportService;
import com.kitchenledger.service.RecipeService;
import com.kitchenledger.service.subtitles.SubtitleService;
import com.kitchenledger.web.dto.ImportCommitRequest;
import com.kitchenledger.web.dto.ImportCommitResponse;
import com.kitchenledger.web.dto.ImportExtractResponse;
import com.kitchenledger.web.dto.ImportPreviewResponse;
import com.kitchenledger.web.error.BadRequestException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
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
    private final ImportExtractService extractService;
    private final SubtitleService subtitles;

    public ImportController(
            ImportService importService,
            ImportDuplicateFinder duplicateFinder,
            RecipeService recipeService,
            ImportExtractService extractService,
            SubtitleService subtitles) {
        this.importService = importService;
        this.duplicateFinder = duplicateFinder;
        this.recipeService = recipeService;
        this.extractService = extractService;
        this.subtitles = subtitles;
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

    /** Whether built-in extraction is available, for every signed-in user. */
    @GetMapping("/llm")
    public ImportExtractService.Status llmStatus() {
        return extractService.status();
    }

    /** Pasted text → the configured LLM → the same preview as pasted JSON (plus the JSON itself). */
    @PostMapping("/extract")
    public ImportExtractResponse extract(@Valid @RequestBody ExtractRequest request) {
        return extractService.extract(
                CurrentUser.requireId(), request.templateId(), request.text(), request.sourceUrl(), request.requestId());
    }

    /** Called by the page when the user cancels; the model call is aborted if it is still running. */
    @PostMapping("/extract/{requestId}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancel(@PathVariable String requestId) {
        extractService.cancel(CurrentUser.requireId(), requestId);
    }

    /** The text length is checked in the service, so the user gets the real count and limit back. */
    public record ExtractRequest(
            @NotNull Long templateId, String text, @Size(max = 2048) String sourceUrl,
            @Size(max = 64) String requestId) {
    }

    /** Whether "Get subtitles" is available (yt-dlp set up), for every signed-in user. */
    @GetMapping("/subtitles")
    public SubtitleService.Status subtitleStatus() {
        return subtitles.status();
    }

    /** A YouTube link → its subtitles as timestamped text for the source box. */
    @PostMapping("/subtitles")
    public SubtitleService.Subtitles fetchSubtitles(@Valid @RequestBody SubtitleRequest request) {
        return subtitles.fetch(CurrentUser.requireId(), request.url(), request.requestId());
    }

    @PostMapping("/subtitles/{requestId}/cancel")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void cancelSubtitles(@PathVariable String requestId) {
        subtitles.cancel(CurrentUser.requireId(), requestId);
    }

    public record SubtitleRequest(@Size(max = 2048) String url, @Size(max = 64) String requestId) {
    }
}
