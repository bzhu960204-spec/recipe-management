package com.kitchenledger.web;

import com.kitchenledger.service.AppSettingService;
import com.kitchenledger.service.SourceThumbnailService;
import com.kitchenledger.service.llm.LlmClient;
import com.kitchenledger.service.llm.LlmSettingsService;
import com.kitchenledger.service.subtitles.SubtitleService;
import com.kitchenledger.service.subtitles.SubtitleSettingsService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Admin-only runtime settings. Gated by SecurityConfig's /api/admin/** -> ADMIN rule. */
@RestController
@RequestMapping("/api/admin/settings")
public class AdminSettingController {

    private final AppSettingService settings;
    private final SourceThumbnailService thumbnails;
    private final LlmSettingsService llmSettings;
    private final LlmClient llmClient;
    private final SubtitleSettingsService subtitleSettings;
    private final SubtitleService subtitles;

    public AdminSettingController(
            AppSettingService settings,
            SourceThumbnailService thumbnails,
            LlmSettingsService llmSettings,
            LlmClient llmClient,
            SubtitleSettingsService subtitleSettings,
            SubtitleService subtitles) {
        this.settings = settings;
        this.thumbnails = thumbnails;
        this.llmSettings = llmSettings;
        this.llmClient = llmClient;
        this.subtitleSettings = subtitleSettings;
        this.subtitles = subtitles;
    }

    @GetMapping("/subtitles")
    public SubtitleSettingsService.View getSubtitles() {
        return subtitleSettings.view();
    }

    @PutMapping("/subtitles")
    public SubtitleSettingsService.View setSubtitles(@Valid @RequestBody SubtitleSettingsRequest request) {
        return subtitleSettings.save(request.toUpdate());
    }

    /** Runs "yt-dlp --version" with the path in the form, saved or not. */
    @PostMapping("/subtitles/test")
    public SubtitleService.Check testSubtitles(@Valid @RequestBody SubtitleSettingsRequest request) {
        return subtitles.test(subtitleSettings.candidate(request.toUpdate()));
    }

    /** Runs "yt-dlp -U" with the saved settings. */
    @PostMapping("/subtitles/update")
    public SubtitleService.Check updateYtDlp() {
        return subtitles.update();
    }

    public record SubtitleSettingsRequest(
            @Size(max = 500) String ytdlpPath, Boolean useProxy, @Size(max = 200) String languages) {

        SubtitleSettingsService.Update toUpdate() {
            return new SubtitleSettingsService.Update(ytdlpPath, useProxy, languages);
        }
    }

    @GetMapping("/llm")
    public LlmSettingsService.View getLlm() {
        return llmSettings.view();
    }

    @PutMapping("/llm")
    public LlmSettingsService.View setLlm(@Valid @RequestBody LlmRequest request) {
        return llmSettings.save(request.toUpdate());
    }

    /** Tries the settings in the form, saved or not; a blank API key means "the saved one". */
    @PostMapping("/llm/test")
    public LlmClient.TestResult testLlm(@Valid @RequestBody LlmRequest request) {
        return llmClient.test(llmSettings.candidate(request.toUpdate()));
    }

    public record LlmRequest(
            @Size(max = 500) String baseUrl,
            @Size(max = 200) String model,
            Integer timeoutSeconds,
            Boolean useProxy,
            @Size(max = 500) String apiKey,
            Boolean clearApiKey) {

        LlmSettingsService.Update toUpdate() {
            return new LlmSettingsService.Update(
                    baseUrl, model, timeoutSeconds, useProxy, apiKey, Boolean.TRUE.equals(clearApiKey));
        }
    }

    @GetMapping("/proxy")
    public ProxyResponse getProxy() {
        return ProxyResponse.parse(settings.get(SourceThumbnailService.PROXY_SETTING_KEY).orElse(null));
    }

    @PutMapping("/proxy")
    public ProxyResponse setProxy(@Valid @RequestBody ProxyRequest request) {
        settings.put(SourceThumbnailService.PROXY_SETTING_KEY, request.toValue());
        return ProxyResponse.parse(request.toValue());
    }

    @PostMapping("/proxy/test")
    public SourceThumbnailService.TestResult testProxy(@Valid @RequestBody ProxyRequest request) {
        return thumbnails.testProxy(request.host(), request.port());
    }

    public record ProxyRequest(
            @Size(max = 255) String host,
            @Min(1) @Max(65535) Integer port) {

        /** Combines the fields into the stored "host:port", or null when either is missing (= direct). */
        String toValue() {
            if (host == null || host.isBlank() || port == null) {
                return null;
            }
            return host.trim() + ":" + port;
        }
    }

    public record ProxyResponse(String host, Integer port) {

        static ProxyResponse parse(String value) {
            if (value == null || value.isBlank()) {
                return new ProxyResponse(null, null);
            }
            int colon = value.lastIndexOf(':');
            if (colon <= 0) {
                return new ProxyResponse(value, null);
            }
            Integer port = null;
            try {
                port = Integer.valueOf(value.substring(colon + 1).trim());
            } catch (NumberFormatException ignored) {
                // A malformed stored value degrades to "host only"; the admin can re-save it.
            }
            return new ProxyResponse(value.substring(0, colon), port);
        }
    }
}
