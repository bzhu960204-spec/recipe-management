package com.kitchenledger.service.subtitles;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class TrackChooserTest {

    private static final List<String> PREFERRED = List.of("zh-Hans", "zh", "en");

    private static JsonNode info(String json) throws Exception {
        return new ObjectMapper().readTree(json);
    }

    @Test
    @DisplayName("an uploaded track in the preferred order wins, an exact code before a regional variant")
    void uploadedInPreferredOrder() throws Exception {
        JsonNode info = info("""
                {"language": "zh", "subtitles": {"en": [{"name": "English"}], "zh-CN": [{"name": "Chinese (China)"}],
                 "live_chat": [{}]},
                 "automatic_captions": {"zh-Hans": [{}], "zh-orig": [{}]}}""");

        assertThat(TrackChooser.choose(info, PREFERRED))
                .contains(new TrackChooser.Track("zh-CN", false, "Chinese (China)"));
    }

    @Test
    @DisplayName("without uploaded subtitles, only the spoken-language automatic track is used, never a translation")
    void automaticOriginalOnly() throws Exception {
        JsonNode english = info("""
                {"language": "en", "subtitles": {},
                 "automatic_captions": {"zh-Hans": [{"name": "Chinese (Simplified)"}],
                                        "en-orig": [{"name": "English (Original)"}], "en": [{}]}}""");
        JsonNode noOrigMarker = info("""
                {"language": "zh", "automatic_captions": {"en": [{}], "zh": [{"name": "Chinese"}]}}""");

        assertThat(TrackChooser.choose(english, PREFERRED))
                .contains(new TrackChooser.Track("en-orig", true, "English (Original)"));
        assertThat(TrackChooser.choose(noOrigMarker, PREFERRED))
                .contains(new TrackChooser.Track("zh", true, "Chinese"));
    }

    @Test
    @DisplayName("an uploaded track in the video's own language, then any uploaded track, then nothing")
    void fallbacks() throws Exception {
        JsonNode japanese = info("""
                {"language": "ja", "subtitles": {"ko": [{}], "ja": [{"name": "Japanese"}]},
                 "automatic_captions": {"ja-orig": [{}]}}""");
        JsonNode otherOnly = info("""
                {"subtitles": {"ko": [{}]}, "automatic_captions": {"en": [{}]}}""");
        JsonNode none = info("""
                {"language": "en", "subtitles": {}, "automatic_captions": {"zh-Hans": [{}]}}""");

        assertThat(TrackChooser.choose(japanese, PREFERRED)).map(TrackChooser.Track::key).contains("ja");
        assertThat(TrackChooser.choose(otherOnly, PREFERRED)).map(TrackChooser.Track::key).contains("ko");
        assertThat(TrackChooser.choose(none, PREFERRED)).isEmpty();
    }
}
