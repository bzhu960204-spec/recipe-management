package com.kitchenledger.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.service.llm.LlmClient;
import com.kitchenledger.service.llm.LlmSettingsService;
import com.kitchenledger.web.dto.ImportExtractResponse;
import com.kitchenledger.web.dto.TemplateSummaryResponse;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import com.kitchenledger.web.error.UnreadableReplyException;
import com.kitchenledger.web.error.UpstreamException;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Runs extraction against a stand-in OpenAI-compatible server on a random local port. */
class ImportExtractIntegrationTest extends IntegrationTestSupport {

    private static final String RECIPE_JSON = """
            {"title": "Tomato and egg", "source": {"name": "Some channel", "url": "https://made-up.example"},
             "servings": 2, "ingredients": [{"quantity": 2, "unit": "个", "name": "番茄"}],
             "steps": [{"instruction": "Fry {the eggs} first"}]}""";

    @Autowired
    private ImportExtractService extract;

    @Autowired
    private LlmSettingsService llmSettings;

    @Autowired
    private AppSettingService appSettings;

    @Autowired
    private TemplateService templateService;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private LlmClient llmClient;

    private HttpServer server;
    private final List<Received> received = new CopyOnWriteArrayList<>();
    private volatile Function<JsonNode, Answer> responder;
    private Long templateId;

    private record Received(JsonNode body, String authorization) {
    }

    private record Answer(int status, String body, long delayMs) {

        static Answer ok(String content) {
            return new Answer(200, completion(content), 0);
        }
    }

    private static String completion(String content) {
        try {
            return new ObjectMapper().writeValueAsString(Map.of(
                    "model", "fake-model-1",
                    "choices", List.of(Map.of("message", Map.of("role", "assistant", "content", content))),
                    "usage", Map.of("prompt_tokens", 120, "completion_tokens", 80)));
        } catch (IOException ex) {
            throw new IllegalStateException(ex);
        }
    }

    @BeforeEach
    void startFakeService() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/chat/completions", exchange -> {
            JsonNode body = objectMapper.readTree(exchange.getRequestBody());
            received.add(new Received(body, exchange.getRequestHeaders().getFirst("Authorization")));
            Answer answer = responder.apply(body);
            try {
                Thread.sleep(answer.delayMs());
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
            }
            byte[] bytes = answer.body().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            try (OutputStream out = exchange.getResponseBody()) {
                exchange.sendResponseHeaders(answer.status(), bytes.length);
                out.write(bytes);
            } catch (IOException ignored) {
                // The client gave up (timeout or cancel); nothing left to answer.
            }
        });
        server.setExecutor(Executors.newCachedThreadPool());
        server.start();

        // Each test uses its own model name, so the "this service has no JSON mode" memory never leaks between tests.
        llmSettings.save(new LlmSettingsService.Update(
                "http://127.0.0.1:" + server.getAddress().getPort() + "/v1/chat/completions/",
                "model-" + System.nanoTime(), 30, false, "sk-test-abcd1234", false));
        templateId = templateService.list(adminId()).stream()
                .filter(template -> template.slug().equals("recipe-extraction"))
                .map(TemplateSummaryResponse::id)
                .findFirst().orElseThrow();
    }

    @AfterEach
    void stopFakeService() {
        server.stop(0);
        llmSettings.save(new LlmSettingsService.Update(null, null, null, false, null, true));
    }

    @Test
    @DisplayName("sends the template prompt and the text; the answer is cleaned, previewed and gets the source link")
    void extractsAPreview() {
        responder = body -> Answer.ok("Here you go:\n```json\n" + RECIPE_JSON + "\n```\nEnjoy!");

        ImportExtractResponse result = extract.extract(
                adminId(), templateId, "字幕：先炒鸡蛋……", "https://youtu.be/abcdefghijk", null);

        assertThat(result.recipeCount()).isEqualTo(1);
        assertThat(result.items().get(0).recipe().title()).isEqualTo("Tomato and egg");
        assertThat(result.items().get(0).recipe().source().url()).isEqualTo("https://youtu.be/abcdefghijk");
        assertThat(result.items().get(0).recipe().source().name()).isEqualTo("Some channel");
        assertThat(result.json()).contains("\"url\" : \"https://youtu.be/abcdefghijk\"").doesNotContain("```");
        assertThat(result.model()).isEqualTo("fake-model-1");

        Received request = received.get(0);
        assertThat(request.authorization()).isEqualTo("Bearer sk-test-abcd1234");
        assertThat(request.body().path("temperature").asInt()).isZero();
        assertThat(request.body().path("response_format").path("type").asText()).isEqualTo("json_object");
        assertThat(request.body().path("messages").get(0).path("role").asText()).isEqualTo("system");
        assertThat(request.body().path("messages").get(0).path("content").asText())
                .isEqualTo(templateService.get(adminId(), templateId, null).version().schema());
        assertThat(request.body().path("messages").get(1).path("content").asText()).isEqualTo("字幕：先炒鸡蛋……");
    }

    @Test
    @DisplayName("a service without JSON mode is asked again without it, and not asked with it next time")
    void retriesWithoutJsonMode() {
        responder = body -> body.has("response_format")
                ? new Answer(400, "{\"error\":{\"message\":\"response_format is not supported\"}}", 0)
                : Answer.ok(RECIPE_JSON);

        extract.extract(adminId(), templateId, "text", null, null);
        extract.extract(adminId(), templateId, "text", null, null);

        assertThat(received).extracting(request -> request.body().has("response_format"))
                .containsExactly(true, false, false);
    }

    @Test
    @DisplayName("an answer without usable recipe JSON is a 422 that carries the answer for fixing by hand")
    void unreadableAnswers() {
        responder = body -> Answer.ok("Sorry, I cannot find a recipe in this transcript.");
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", null, null))
                .isInstanceOfSatisfying(UnreadableReplyException.class, ex ->
                        assertThat(ex.getReply()).isEqualTo("Sorry, I cannot find a recipe in this transcript."));

        responder = body -> Answer.ok("{\"title\": \"Broken\", \"steps\": [}");
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", null, null))
                .isInstanceOf(UnreadableReplyException.class);

        responder = body -> Answer.ok("{\"recipes\": []}");
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", null, null))
                .isInstanceOf(UnreadableReplyException.class)
                .hasMessageContaining("No recipes found");
    }

    @Test
    @DisplayName("errors from the service, a timeout and a cancel each come back with a clear message")
    void serviceErrorsTimeoutAndCancel() throws Exception {
        responder = body -> new Answer(401, "{\"error\":{\"message\":\"Incorrect API key provided\"}}", 0);
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", null, null))
                .isInstanceOfSatisfying(UpstreamException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).contains("API key").contains("Incorrect API key provided");
                });

        appSettings.put("llm.timeout-seconds", "1");
        responder = body -> new Answer(200, completion(RECIPE_JSON), 3_000);
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", null, null))
                .isInstanceOfSatisfying(UpstreamException.class,
                        ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT));

        appSettings.put("llm.timeout-seconds", "30");
        responder = body -> new Answer(200, completion(RECIPE_JSON), 10_000);
        int before = received.size();
        CompletableFuture<ImportExtractResponse> running = CompletableFuture.supplyAsync(
                () -> extract.extract(adminId(), templateId, "text", null, "req-cancel-1"));
        long deadline = System.currentTimeMillis() + 5_000;
        while (received.size() == before && System.currentTimeMillis() < deadline) {
            Thread.sleep(20);
        }
        assertThat(extract.cancel(adminId(), "req-cancel-1")).isTrue();
        assertThatThrownBy(() -> running.get(3, TimeUnit.SECONDS))
                .hasCauseInstanceOf(UpstreamException.class)
                .hasMessageContaining("cancelled");
    }

    @Test
    @DisplayName("not set up is a 404; too much text is a 400 before anything is sent")
    void notConfiguredAndTooLong() {
        responder = body -> Answer.ok(RECIPE_JSON);
        assertThatThrownBy(() -> extract.extract(
                adminId(), templateId, "x".repeat(ImportExtractService.MAX_TEXT_CHARS + 1), null, null))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("100,001");
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", "javascript:alert(1)", null))
                .isInstanceOf(BadRequestException.class);

        llmSettings.save(new LlmSettingsService.Update(null, null, null, false, null, true));
        assertThat(extract.status().enabled()).isFalse();
        assertThatThrownBy(() -> extract.extract(adminId(), templateId, "text", null, null))
                .isInstanceOf(NotFoundException.class);
        assertThat(received).isEmpty();
    }

    @Test
    @DisplayName("settings show only the end of the key, keep it when the form leaves it blank, and test the connection")
    void settingsAndConnectionTest() {
        LlmSettingsService.View view = llmSettings.view();
        assertThat(view.baseUrl()).endsWith("/v1");
        assertThat(view.apiKeySet()).isTrue();
        assertThat(view.apiKeyHint()).isEqualTo("…1234");
        assertThat(extract.status().enabled()).isTrue();

        LlmSettingsService.Update keepKey = new LlmSettingsService.Update(
                view.baseUrl(), view.model(), 60, false, "", false);
        assertThat(llmSettings.save(keepKey).apiKeyHint()).isEqualTo("…1234");
        assertThatThrownBy(() -> llmSettings.save(new LlmSettingsService.Update(
                "ftp://example.com", view.model(), 60, false, null, false))).isInstanceOf(BadRequestException.class);

        responder = body -> Answer.ok("OK");
        LlmClient.TestResult result = llmClient.test(llmSettings.candidate(keepKey));
        assertThat(result.ok()).isTrue();
        assertThat(result.message()).contains("fake-model-1");
        assertThat(received.get(0).body().has("response_format")).isFalse();
    }
}
