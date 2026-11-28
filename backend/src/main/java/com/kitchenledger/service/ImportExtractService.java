package com.kitchenledger.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.kitchenledger.service.llm.JsonExtractor;
import com.kitchenledger.service.llm.LlmClient;
import com.kitchenledger.service.llm.LlmSettingsService;
import com.kitchenledger.web.dto.ImportExtractResponse;
import com.kitchenledger.web.dto.ImportPreviewResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import com.kitchenledger.web.error.UnreadableReplyException;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Built-in extraction (docs/improvement/designs/llm-extraction.md): pasted text plus a template's prompt
 * go to the configured LLM, and its answer goes through the same preview and duplicate check as pasted
 * JSON. Deliberately not transactional: the model call can take minutes.
 */
@Service
public class ImportExtractService {

    /** About an hour of video subtitles. */
    public static final int MAX_TEXT_CHARS = 100_000;
    private static final int MAX_REPLY_CHARS = 2_000;
    private static final Pattern REQUEST_ID = Pattern.compile("[A-Za-z0-9-]{1,64}");

    private final LlmSettingsService llmSettings;
    private final LlmClient llmClient;
    private final TemplateService templateService;
    private final ImportService importService;
    private final ImportDuplicateFinder duplicateFinder;
    private final ObjectMapper objectMapper;

    public ImportExtractService(
            LlmSettingsService llmSettings,
            LlmClient llmClient,
            TemplateService templateService,
            ImportService importService,
            ImportDuplicateFinder duplicateFinder,
            ObjectMapper objectMapper) {
        this.llmSettings = llmSettings;
        this.llmClient = llmClient;
        this.templateService = templateService;
        this.importService = importService;
        this.duplicateFinder = duplicateFinder;
        this.objectMapper = objectMapper;
    }

    /** For every signed-in user (decision L4): whether the Import page offers "Extract". */
    public record Status(boolean enabled, String model) {
    }

    public Status status() {
        return llmSettings.configured()
                .map(config -> new Status(true, config.model()))
                .orElse(new Status(false, null));
    }

    public ImportExtractResponse extract(
            Long ownerId, Long templateId, String text, String sourceUrl, String requestId) {
        LlmSettingsService.Config config = llmSettings.configured().orElseThrow(() -> new NotFoundException(
                "No LLM is set up. An admin can add one under Settings → LLM."));
        if (text == null || text.isBlank()) {
            throw new BadRequestException("Paste a transcript or some recipe text first");
        }
        if (text.length() > MAX_TEXT_CHARS) {
            throw new BadRequestException(String.format(Locale.ROOT,
                    "The text is %,d characters; the limit is %,d. Cut it down (an intro or outro, sponsor "
                            + "segments) and try again.", text.length(), MAX_TEXT_CHARS));
        }
        String url = sourceUrl == null || sourceUrl.isBlank() ? null : requireHttpUrl(sourceUrl.trim());
        String prompt = templateService.get(ownerId, templateId, null).version().schema();

        LlmClient.Reply reply = llmClient.chat(config, prompt, text, ownerId + ":" + requestKey(requestId));

        String snippet = reply.content().length() > MAX_REPLY_CHARS
                ? reply.content().substring(0, MAX_REPLY_CHARS)
                : reply.content();
        String json = JsonExtractor.extract(reply.content()).orElseThrow(() -> new UnreadableReplyException(
                "The model's answer did not contain any JSON.", snippet));
        JsonNode root;
        try {
            root = objectMapper.readTree(json);
        } catch (JsonProcessingException ex) {
            throw new UnreadableReplyException(
                    "The model's answer is not valid JSON: " + ex.getOriginalMessage(), snippet);
        }
        if (url != null) {
            applySourceUrl(root, url);
        }

        ImportPreviewResponse preview;
        try {
            preview = importService.preview(root);
        } catch (BadRequestException ex) {
            throw new UnreadableReplyException(ex.getMessage(), snippet);
        }
        ImportPreviewResponse annotated = duplicateFinder.annotate(ownerId, preview);
        return new ImportExtractResponse(
                annotated.recipeCount(), annotated.items(), pretty(root), reply.model(), reply.elapsedMs());
    }

    /** False when the extraction already finished (or never started). */
    public boolean cancel(Long ownerId, String requestId) {
        return REQUEST_ID.matcher(requestId).matches() && llmClient.cancel(ownerId + ":" + requestId);
    }

    /** The link the user typed beats whatever the model wrote: models rarely see the real URL. */
    private void applySourceUrl(JsonNode root, String url) {
        for (JsonNode node : importService.extractRecipeNodes(root)) {
            if (!(node instanceof ObjectNode recipe)) {
                continue;
            }
            JsonNode source = recipe.get("source");
            if (source instanceof ObjectNode object) {
                object.put("url", url);
            } else {
                ObjectNode replacement = recipe.putObject("source");
                if (source != null && source.isTextual() && !source.asText().trim().startsWith("http")) {
                    replacement.put("name", source.asText().trim());
                }
                replacement.put("url", url);
            }
        }
    }

    private String pretty(JsonNode root) {
        try {
            return objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(root);
        } catch (JsonProcessingException ex) {
            return root.toString();
        }
    }

    private static String requestKey(String requestId) {
        if (requestId == null || requestId.isBlank()) {
            return UUID.randomUUID().toString();
        }
        if (!REQUEST_ID.matcher(requestId).matches()) {
            throw new BadRequestException("Invalid request id");
        }
        return requestId;
    }

    private static String requireHttpUrl(String value) {
        try {
            URI uri = new URI(value);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            if ((scheme.equals("http") || scheme.equals("https")) && uri.getHost() != null) {
                return value;
            }
        } catch (URISyntaxException ignored) {
            // Falls through to the same message as a non-http link.
        }
        throw new BadRequestException("The source link must start with http:// or https://");
    }
}
