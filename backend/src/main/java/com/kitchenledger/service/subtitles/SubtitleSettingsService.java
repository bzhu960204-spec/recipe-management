package com.kitchenledger.service.subtitles;

import com.kitchenledger.config.AppProperties;
import com.kitchenledger.service.AppSettingService;
import com.kitchenledger.service.SourceThumbnailService;
import com.kitchenledger.web.error.BadRequestException;
import org.springframework.stereotype.Service;

import java.net.InetSocketAddress;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Settings → Subtitles (docs/improvement/designs/youtube-subtitles.md §3.1): where yt-dlp is, whether it
 * goes through the server proxy, and the preferred subtitle languages. The path from the environment
 * (KL_YTDLP_PATH) wins over the saved one. Read on every call, so a change applies at once.
 */
@Service
public class SubtitleSettingsService {

    static final String PATH = "subtitles.ytdlp-path";
    static final String USE_PROXY = "subtitles.use-proxy";
    static final String LANGUAGES = "subtitles.languages";

    public static final List<String> DEFAULT_LANGUAGES = List.of("zh-Hans", "zh", "en");
    private static final Pattern LANGUAGE = Pattern.compile("[A-Za-z]{2,3}(-[A-Za-z0-9]{1,8}){0,2}");
    private static final int MAX_LANGUAGES = 10;

    private final AppSettingService settings;
    private final String environmentPath;

    public SubtitleSettingsService(AppSettingService settings, AppProperties properties) {
        this.settings = settings;
        this.environmentPath = properties.subtitles() == null ? null : blankToNull(properties.subtitles().ytdlpPath());
    }

    /** Everything one fetch needs; {@code proxy} is "http://host:port" or null. */
    public record Config(String ytdlpPath, List<String> languages, String proxy) {
    }

    public record View(String ytdlpPath, boolean pathFromEnvironment, boolean useProxy, List<String> languages) {
    }

    public record Update(String ytdlpPath, Boolean useProxy, String languages) {
    }

    public Optional<Config> configured() {
        String path = currentPath();
        return path == null ? Optional.empty() : Optional.of(new Config(path, languages(), proxy(useProxy())));
    }

    public View view() {
        return new View(currentPath(), environmentPath != null, useProxy(), languages());
    }

    /** The path from the environment stays as it is; the saved one only applies without it. */
    public View save(Update update) {
        List<String> languages = parseLanguages(update.languages());
        if (environmentPath == null) {
            settings.put(PATH, blankToNull(update.ytdlpPath()));
        }
        settings.put(USE_PROXY, String.valueOf(Boolean.TRUE.equals(update.useProxy())));
        settings.put(LANGUAGES, String.join(",", languages));
        return view();
    }

    /** The settings as they would be after {@code update}, for "Test" before saving. */
    public Config candidate(Update update) {
        String path = environmentPath != null ? environmentPath : blankToNull(update.ytdlpPath());
        if (path == null) {
            throw new BadRequestException("Enter the path to yt-dlp first");
        }
        return new Config(path, parseLanguages(update.languages()), proxy(Boolean.TRUE.equals(update.useProxy())));
    }

    /** "zh-Hans, zh, en" → [zh-Hans, zh, en]; blank means the default. */
    static List<String> parseLanguages(String value) {
        if (value == null || value.isBlank()) {
            return DEFAULT_LANGUAGES;
        }
        List<String> languages = Arrays.stream(value.split("[,，\\s]+"))
                .map(String::trim)
                .filter(language -> !language.isEmpty())
                .distinct()
                .toList();
        for (String language : languages) {
            if (!LANGUAGE.matcher(language).matches()) {
                throw new BadRequestException("'" + language + "' is not a language code such as zh-Hans or en");
            }
        }
        if (languages.size() > MAX_LANGUAGES) {
            throw new BadRequestException("List at most " + MAX_LANGUAGES + " languages");
        }
        return languages.isEmpty() ? DEFAULT_LANGUAGES : languages;
    }

    private String currentPath() {
        return environmentPath != null ? environmentPath : settings.get(PATH).map(String::trim)
                .filter(path -> !path.isEmpty()).orElse(null);
    }

    private boolean useProxy() {
        return settings.get(USE_PROXY).map(Boolean::parseBoolean).orElse(false);
    }

    private List<String> languages() {
        try {
            return parseLanguages(settings.get(LANGUAGES).orElse(null));
        } catch (BadRequestException ex) {
            return DEFAULT_LANGUAGES;
        }
    }

    private String proxy(boolean enabled) {
        if (!enabled) {
            return null;
        }
        return settings.get(SourceThumbnailService.PROXY_SETTING_KEY)
                .flatMap(SourceThumbnailService::parseProxy)
                .map(SubtitleSettingsService::proxyUrl)
                .orElse(null);
    }

    private static String proxyUrl(InetSocketAddress address) {
        return "http://" + address.getHostString() + ":" + address.getPort();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
