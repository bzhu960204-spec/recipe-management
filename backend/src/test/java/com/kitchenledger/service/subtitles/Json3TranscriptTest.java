package com.kitchenledger.service.subtitles;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class Json3TranscriptTest {

    private static List<Json3Transcript.Line> lines(String json) throws Exception {
        return Json3Transcript.lines(new ObjectMapper().readTree(json));
    }

    @Test
    @DisplayName("fragments join into sentences, Chinese without spaces and English with them")
    void joinsFragments() throws Exception {
        List<Json3Transcript.Line> lines = lines("""
                {"events": [
                  {"tStartMs": 35000, "segs": [{"utf8": "冷冻鱼柳"}, {"utf8": "放水里解冻"}]},
                  {"tStartMs": 36500, "aAppend": 1, "segs": [{"utf8": "\\n"}]},
                  {"tStartMs": 37000, "segs": [{"utf8": "加一点盐。"}]},
                  {"tStartMs": 135000, "segs": [{"utf8": "now fry"}]},
                  {"tStartMs": 136000, "segs": [{"utf8": "the\\u00a0 fish"}]},
                  {"tStartMs": 136000, "segs": [{"utf8": "the\\u00a0 fish"}]},
                  {"tStartMs": 3723000, "dDurationMs": 1000}
                ]}""");

        assertThat(lines).containsExactly(
                new Json3Transcript.Line(35000, "冷冻鱼柳放水里解冻加一点盐。"),
                new Json3Transcript.Line(135000, "now fry the fish"));
        assertThat(Json3Transcript.format(lines)).isEqualTo("[0:35] 冷冻鱼柳放水里解冻加一点盐。\n[2:15] now fry the fish\n");
    }

    @Test
    @DisplayName("a line is closed after a long pause or once it is long, and hours show as h:mm:ss")
    void splitsLongLines() throws Exception {
        List<Json3Transcript.Line> lines = lines("""
                {"events": [
                  {"tStartMs": 0, "segs": [{"utf8": "第一句没有标点"}]},
                  {"tStartMs": 25000, "segs": [{"utf8": "过了很久才说第二句"}]},
                  {"tStartMs": 3723000, "segs": [{"utf8": "%s"}]}
                ]}""".formatted("很".repeat(Json3Transcript.MAX_LINE_CHARS)));

        assertThat(lines).extracting(Json3Transcript.Line::startMs).containsExactly(0L, 25000L, 3723000L);
        assertThat(Json3Transcript.timestamp(3723000)).isEqualTo("1:02:03");
        assertThat(lines(" {\"events\": []}")).isEmpty();
    }
}
