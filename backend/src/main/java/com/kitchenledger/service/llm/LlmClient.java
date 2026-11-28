package com.kitchenledger.service.llm;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;
import com.kitchenledger.service.AppSettingService;
import com.kitchenledger.service.SourceThumbnailService;
import com.kitchenledger.web.error.UpstreamException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.net.ProxySelector;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;

/**
 * Calls an OpenAI-compatible Chat Completions endpoint (OpenAI, DeepSeek, Qwen, Moonshot, Ollama,
 * LM Studio…; decision L1). JSON mode is asked for first; a service that rejects it is asked again
 * without, and remembered so later calls skip the failed attempt.
 */
@Service
public class LlmClient {

    private static final Logger log = LoggerFactory.getLogger(LlmClient.class);
    private static final int MAX_ERROR_CHARS = 300;

    private final ObjectMapper objectMapper;
    private final AppSettingService appSettings;
    private final Map<String, CompletableFuture<?>> inFlight = new ConcurrentHashMap<>();
    private final Set<String> withoutJsonMode = ConcurrentHashMap.newKeySet();

    public LlmClient(ObjectMapper objectMapper, AppSettingService appSettings) {
        this.objectMapper = objectMapper;
        this.appSettings = appSettings;
    }

    public record Reply(String content, String model, Integer promptTokens, Integer completionTokens, long elapsedMs) {
    }

    public record TestResult(boolean ok, String message) {
    }

    /**
     * One system and one user message, temperature 0. {@code requestKey}, when given, lets
     * {@link #cancel} abort the call from another request.
     */
    public Reply chat(LlmSettingsService.Config config, String system, String user, String requestKey) {
        return chat(config, system, user, requestKey, null);
    }

    /** Aborts a running call; false when there is nothing (any more) to cancel. */
    public boolean cancel(String requestKey) {
        CompletableFuture<?> running = inFlight.remove(requestKey);
        return running != null && running.cancel(true);
    }

    /** A tiny request that proves the address, key and model work, for Settings → LLM. */
    public TestResult test(LlmSettingsService.Config config) {
        if (!config.complete()) {
            return new TestResult(false, "Enter a base URL and a model first.");
        }
        try {
            Reply reply = chat(config, "Reply with the single word OK.", "ping", null, 16);
            return new TestResult(true, "Connected. " + reply.model() + " answered in "
                    + String.format("%.1f", reply.elapsedMs() / 1000.0) + " s.");
        } catch (UpstreamException ex) {
            return new TestResult(false, ex.getMessage());
        }
    }

    private Reply chat(
            LlmSettingsService.Config config, String system, String user, String requestKey, Integer maxTokens) {
        String mode = config.baseUrl() + "|" + config.model();
        boolean jsonMode = maxTokens == null && !withoutJsonMode.contains(mode);
        try {
            return send(config, body(config, system, user, jsonMode, maxTokens), requestKey);
        } catch (Rejected rejected) {
            if (jsonMode && (rejected.status == 400 || rejected.status == 422)) {
                log.info("LLM {} rejected response_format ({}); retrying without it", config.model(), rejected.status);
                withoutJsonMode.add(mode);
                try {
                    return send(config, body(config, system, user, false, null), requestKey);
                } catch (Rejected again) {
                    throw again.toUpstream();
                }
            }
            throw rejected.toUpstream();
        }
    }

    private String body(
            LlmSettingsService.Config config, String system, String user, boolean jsonMode, Integer maxTokens) {
        ObjectNode body = objectMapper.createObjectNode();
        body.put("model", config.model());
        ArrayNode messages = body.putArray("messages");
        messages.addObject().put("role", "system").put("content", system);
        messages.addObject().put("role", "user").put("content", user);
        body.put("temperature", 0);
        body.put("stream", false);
        if (jsonMode) {
            body.putObject("response_format").put("type", "json_object");
        }
        if (maxTokens != null) {
            body.put("max_tokens", maxTokens);
        }
        return body.toString();
    }

    private Reply send(LlmSettingsService.Config config, String body, String requestKey) throws Rejected {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(config.baseUrl() + "/chat/completions"))
                .timeout(Duration.ofSeconds(config.timeoutSeconds()))
                .header("Content-Type", "application/json")
                .header("Accept", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        if (config.apiKey() != null) {
            request.header("Authorization", "Bearer " + config.apiKey());
        }

        long started = System.nanoTime();
        CompletableFuture<HttpResponse<String>> call = client(config)
                .sendAsync(request.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        if (requestKey != null) {
            inFlight.put(requestKey, call);
        }
        HttpResponse<String> response;
        try {
            response = call.get();
        } catch (CancellationException ex) {
            throw new UpstreamException(HttpStatus.CONFLICT, "Extraction cancelled.");
        } catch (InterruptedException ex) {
            call.cancel(true);
            Thread.currentThread().interrupt();
            throw new UpstreamException(HttpStatus.CONFLICT, "Extraction cancelled.");
        } catch (ExecutionException ex) {
            throw unreachable(config, ex.getCause());
        } finally {
            if (requestKey != null) {
                inFlight.remove(requestKey, call);
            }
        }
        long elapsedMs = (System.nanoTime() - started) / 1_000_000;

        if (response.statusCode() / 100 != 2) {
            throw new Rejected(response.statusCode(), errorMessage(response.body()));
        }
        return parse(config, response.body(), elapsedMs);
    }

    private HttpClient client(LlmSettingsService.Config config) {
        HttpClient.Builder builder = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(Math.min(10, config.timeoutSeconds())))
                .followRedirects(HttpClient.Redirect.NEVER);
        if (config.useProxy()) {
            appSettings.get(SourceThumbnailService.PROXY_SETTING_KEY)
                    .flatMap(SourceThumbnailService::parseProxy)
                    .ifPresent(proxy -> builder.proxy(ProxySelector.of(proxy)));
        }
        return builder.build();
    }

    private Reply parse(LlmSettingsService.Config config, String body, long elapsedMs) {
        JsonNode root;
        try {
            root = objectMapper.readTree(body);
        } catch (JacksonException ex) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY,
                    "The model service did not answer in the Chat Completions format. Check the base URL.");
        }
        JsonNode content = root.path("choices").path(0).path("message").path("content");
        if (!content.isString() || content.asString().isBlank()) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "The model returned an empty answer.");
        }
        String model = root.path("model").asString(config.model());
        Integer prompt = tokens(root.path("usage").path("prompt_tokens"));
        Integer completion = tokens(root.path("usage").path("completion_tokens"));
        log.info("LLM {} answered in {} ms (prompt tokens: {}, completion tokens: {})",
                model, elapsedMs, prompt, completion);
        return new Reply(content.asString(), model, prompt, completion, elapsedMs);
    }

    /** Token counts are only logged, so an odd value from the service is skipped rather than failing the reply. */
    private static Integer tokens(JsonNode count) {
        return count.isNumber() && count.canConvertToInt() ? count.asInt() : null;
    }

    private static UpstreamException unreachable(LlmSettingsService.Config config, Throwable cause) {
        if (cause instanceof HttpTimeoutException) {
            return new UpstreamException(HttpStatus.GATEWAY_TIMEOUT, "The model did not answer within "
                    + config.timeoutSeconds() + " seconds. Try a shorter text, or raise the timeout in Settings → LLM.");
        }
        if (cause instanceof CancellationException) {
            return new UpstreamException(HttpStatus.CONFLICT, "Extraction cancelled.");
        }
        String reason = cause == null || cause.getMessage() == null ? "" : ": " + cause.getMessage();
        return new UpstreamException(HttpStatus.BAD_GATEWAY,
                "Could not reach the model service at " + config.baseUrl() + reason);
    }

    /** The service's own explanation: OpenAI-style {"error": {"message"}}, or {"error": "..."}, or raw text. */
    private String errorMessage(String body) {
        if (body == null || body.isBlank()) {
            return "";
        }
        String message = body.trim();
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode error = root.path("error");
            if (error.path("message").isString()) {
                message = error.get("message").asString();
            } else if (error.isString()) {
                message = error.asString();
            } else if (root.path("message").isString()) {
                message = root.get("message").asString();
            }
        } catch (JacksonException ignored) {
            // Not JSON: an HTML error page or plain text. Use it as it is, shortened.
        }
        return message.length() > MAX_ERROR_CHARS ? message.substring(0, MAX_ERROR_CHARS) + "…" : message;
    }

    /** A non-2xx answer; kept internal so a JSON-mode rejection can be retried before it reaches the user. */
    private static final class Rejected extends Exception {

        final int status;
        final String reason;

        Rejected(int status, String reason) {
            super(null, null, false, false);
            this.status = status;
            this.reason = reason;
        }

        UpstreamException toUpstream() {
            String detail = reason.isEmpty() ? "" : ": " + reason;
            String message = switch (status) {
                case 401, 403 -> "The model service rejected the API key (" + status + ")" + detail;
                case 404 -> "The model service answered 404" + detail + ". Check the base URL and the model name.";
                case 429 -> "The model service is rate-limiting or out of quota (429)" + detail;
                default -> "The model service answered " + status + detail;
            };
            return new UpstreamException(HttpStatus.BAD_GATEWAY, message);
        }
    }
}
