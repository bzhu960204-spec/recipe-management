package com.kitchenledger.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.List;

@ConfigurationProperties(prefix = "kitchen-ledger")
public record AppProperties(
        Jwt jwt, Storage storage, Backup backup, Security security, Admin admin, Llm llm, Subtitles subtitles) {

    public record Jwt(String secret, long expirationMinutes, String issuer) {
    }

    public record Storage(String uploadDir, long maxImageBytes) {
    }

    public record Backup(String dir, int autoIntervalHours, int keep) {
    }

    public record Security(int maxFailedLogins, int lockoutMinutes, List<String> allowedOrigins) {
    }

    public record Admin(String username, String password, String displayName) {
    }

    /** LLM settings from the environment; any non-blank value wins over the one saved in Settings. */
    public record Llm(String baseUrl, String apiKey, String model) {
    }

    /** Where yt-dlp lives, from the environment; wins over Settings → Subtitles when non-blank. */
    public record Subtitles(String ytdlpPath) {
    }
}
