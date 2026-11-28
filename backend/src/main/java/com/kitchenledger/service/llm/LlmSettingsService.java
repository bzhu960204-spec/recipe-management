package com.kitchenledger.service.llm;

import com.kitchenledger.config.AppProperties;
import com.kitchenledger.service.AppSettingService;
import com.kitchenledger.web.error.BadRequestException;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.Optional;

/**
 * Where the LLM settings come from: environment variables first (kitchen-ledger.llm.*), then what an
 * admin saved under Settings → LLM (app_settings). Read on every call, so a change applies at once.
 */
@Service
public class LlmSettingsService {

    static final String BASE_URL = "llm.base-url";
    static final String API_KEY = "llm.api-key";
    static final String MODEL = "llm.model";
    static final String TIMEOUT = "llm.timeout-seconds";
    static final String USE_PROXY = "llm.use-proxy";

    public static final int DEFAULT_TIMEOUT_SECONDS = 120;
    static final int MAX_TIMEOUT_SECONDS = 600;

    private final AppSettingService settings;
    private final AppProperties.Llm environment;

    public LlmSettingsService(AppSettingService settings, AppProperties properties) {
        this.settings = settings;
        this.environment = properties.llm() == null ? new AppProperties.Llm(null, null, null) : properties.llm();
    }

    /** Everything needed for one call. {@code apiKey} is null for services that need none (Ollama). */
    public record Config(String baseUrl, String apiKey, String model, int timeoutSeconds, boolean useProxy) {

        public boolean complete() {
            return baseUrl != null && model != null;
        }
    }

    /**
     * What the Settings card shows. The key itself never leaves the server: only whether one is set and
     * its last four characters. {@code *FromEnvironment} marks fields the form cannot change.
     */
    public record View(
            String baseUrl, String model, int timeoutSeconds, boolean useProxy, boolean apiKeySet, String apiKeyHint,
            boolean baseUrlFromEnvironment, boolean apiKeyFromEnvironment, boolean modelFromEnvironment) {
    }

    /** {@code apiKey} null or blank keeps the saved key; {@code clearApiKey} removes it. */
    public record Update(
            String baseUrl, String model, Integer timeoutSeconds, Boolean useProxy, String apiKey,
            boolean clearApiKey) {
    }

    public Config current() {
        return new Config(
                normaliseBaseUrl(pick(environment.baseUrl(), BASE_URL)),
                pick(environment.apiKey(), API_KEY),
                pick(environment.model(), MODEL),
                settings.get(TIMEOUT).map(LlmSettingsService::parseTimeout).orElse(DEFAULT_TIMEOUT_SECONDS),
                settings.get(USE_PROXY).map(Boolean::parseBoolean).orElse(false));
    }

    public Optional<Config> configured() {
        Config config = current();
        return config.complete() ? Optional.of(config) : Optional.empty();
    }

    public View view() {
        Config config = current();
        return new View(config.baseUrl(), config.model(), config.timeoutSeconds(), config.useProxy(),
                config.apiKey() != null, hint(config.apiKey()),
                present(environment.baseUrl()), present(environment.apiKey()), present(environment.model()));
    }

    /** Fields that come from the environment are left as they are in the database. */
    public View save(Update update) {
        Config candidate = candidate(update);
        if (!present(environment.baseUrl())) {
            settings.put(BASE_URL, candidate.baseUrl());
        }
        if (!present(environment.model())) {
            settings.put(MODEL, candidate.model());
        }
        settings.put(TIMEOUT, String.valueOf(candidate.timeoutSeconds()));
        settings.put(USE_PROXY, String.valueOf(candidate.useProxy()));
        if (present(environment.apiKey())) {
            // The environment key wins anyway; do not leave a second copy in the database (and backups).
            return view();
        }
        if (update.clearApiKey()) {
            settings.put(API_KEY, null);
        } else if (update.apiKey() != null && !update.apiKey().isBlank()) {
            settings.put(API_KEY, update.apiKey().trim());
        }
        return view();
    }

    /**
     * The settings as they would be after {@code update}, for "Test connection" before saving. Fields
     * set in the environment keep their environment value, as they would after saving.
     */
    public Config candidate(Update update) {
        String baseUrl = present(environment.baseUrl()) ? environment.baseUrl() : blankToNull(update.baseUrl());
        if (baseUrl != null) {
            validateBaseUrl(baseUrl);
        }
        String apiKey;
        if (present(environment.apiKey())) {
            apiKey = environment.apiKey().trim();
        } else if (update.clearApiKey()) {
            apiKey = null;
        } else if (update.apiKey() != null && !update.apiKey().isBlank()) {
            apiKey = update.apiKey().trim();
        } else {
            apiKey = settings.get(API_KEY).orElse(null);
        }
        int timeout = update.timeoutSeconds() == null ? DEFAULT_TIMEOUT_SECONDS : update.timeoutSeconds();
        if (timeout < 5 || timeout > MAX_TIMEOUT_SECONDS) {
            throw new BadRequestException("The timeout must be between 5 and " + MAX_TIMEOUT_SECONDS + " seconds");
        }
        return new Config(
                normaliseBaseUrl(baseUrl),
                apiKey,
                present(environment.model()) ? environment.model().trim() : blankToNull(update.model()),
                timeout,
                Boolean.TRUE.equals(update.useProxy()));
    }

    /**
     * Accepts what people paste: with or without a trailing slash, or the full
     * ".../chat/completions" endpoint. Used as the API root, e.g. https://api.openai.com/v1.
     */
    static String normaliseBaseUrl(String value) {
        String url = blankToNull(value);
        if (url == null) {
            return null;
        }
        while (url.endsWith("/")) {
            url = url.substring(0, url.length() - 1);
        }
        if (url.toLowerCase(Locale.ROOT).endsWith("/chat/completions")) {
            url = url.substring(0, url.length() - "/chat/completions".length());
        }
        return url;
    }

    private static void validateBaseUrl(String value) {
        URI uri;
        try {
            uri = new URI(value.trim());
        } catch (URISyntaxException ex) {
            throw new BadRequestException("The base URL is not a valid address");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!(scheme.equals("http") || scheme.equals("https")) || uri.getHost() == null) {
            throw new BadRequestException("The base URL must start with http:// or https://");
        }
    }

    private String pick(String fromEnvironment, String key) {
        return present(fromEnvironment) ? fromEnvironment.trim() : settings.get(key).map(String::trim).orElse(null);
    }

    private static int parseTimeout(String value) {
        try {
            int seconds = Integer.parseInt(value.trim());
            return seconds > 0 ? Math.min(seconds, MAX_TIMEOUT_SECONDS) : DEFAULT_TIMEOUT_SECONDS;
        } catch (NumberFormatException ex) {
            return DEFAULT_TIMEOUT_SECONDS;
        }
    }

    private static String hint(String apiKey) {
        if (apiKey == null) {
            return null;
        }
        return apiKey.length() <= 4 ? "…" : "…" + apiKey.substring(apiKey.length() - 4);
    }

    private static boolean present(String value) {
        return value != null && !value.isBlank();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
