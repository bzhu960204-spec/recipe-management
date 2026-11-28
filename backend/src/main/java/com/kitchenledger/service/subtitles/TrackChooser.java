package com.kitchenledger.service.subtitles;

import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Picks one subtitle track from yt-dlp's info JSON (decision Y2): an uploaded track in the preferred
 * languages, then an uploaded track in the video's own language, then YouTube's automatic captions in
 * the language that is spoken. Never a machine translation: yt-dlp lists those among the automatic
 * captions under the target language, while the spoken-language track is the one marked "-orig".
 */
public final class TrackChooser {

    /** Keys that are passed on to yt-dlp's --sub-langs, which reads them as regular expressions. */
    private static final Pattern SAFE_KEY = Pattern.compile("[A-Za-z0-9_-]{1,40}");

    private TrackChooser() {
    }

    /** {@code key} as yt-dlp names it, {@code auto} for automatic captions, {@code label} for people. */
    public record Track(String key, boolean auto, String label) {
    }

    public static Optional<Track> choose(JsonNode info, List<String> preferred) {
        List<String> uploaded = keys(info.path("subtitles"));
        uploaded.removeIf(key -> key.equals("live_chat"));
        String spoken = info.path("language").isString() ? info.get("language").asString() : null;

        for (String language : preferred) {
            Optional<String> match = match(uploaded, language);
            if (match.isPresent()) {
                return Optional.of(track(info, match.get(), false));
            }
        }
        if (spoken != null) {
            Optional<String> match = match(uploaded, spoken);
            if (match.isPresent()) {
                return Optional.of(track(info, match.get(), false));
            }
        }

        List<String> automatic = keys(info.path("automatic_captions"));
        Optional<String> original = automatic.stream().filter(key -> key.endsWith("-orig")).findFirst();
        if (original.isEmpty() && spoken != null) {
            original = automatic.stream().filter(key -> key.equalsIgnoreCase(spoken)).findFirst();
        }
        if (original.isPresent()) {
            return Optional.of(track(info, original.get(), true));
        }
        // Uploaded subtitles in some other language still beat nothing, and are not machine-made.
        return uploaded.stream().findFirst().map(key -> track(info, key, false));
    }

    /** Exact code first ("zh"), then a regional variant of it ("zh-CN"). */
    private static Optional<String> match(List<String> keys, String language) {
        String wanted = language.toLowerCase(Locale.ROOT);
        return keys.stream().filter(key -> key.toLowerCase(Locale.ROOT).equals(wanted)).findFirst()
                .or(() -> keys.stream().filter(key -> key.toLowerCase(Locale.ROOT).startsWith(wanted + "-")).findFirst());
    }

    private static Track track(JsonNode info, String key, boolean auto) {
        JsonNode formats = info.path(auto ? "automatic_captions" : "subtitles").path(key);
        String name = formats.path(0).path("name").asString("");
        return new Track(key, auto, name.isBlank() ? key : name);
    }

    private static List<String> keys(JsonNode object) {
        List<String> keys = new ArrayList<>();
        if (object.isObject()) {
            for (Iterator<String> names = object.propertyNames().iterator(); names.hasNext(); ) {
                String key = names.next();
                if (SAFE_KEY.matcher(key).matches()) {
                    keys.add(key);
                }
            }
        }
        return keys;
    }
}
