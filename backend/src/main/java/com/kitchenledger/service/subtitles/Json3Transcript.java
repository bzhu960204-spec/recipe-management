package com.kitchenledger.service.subtitles;

import com.fasterxml.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;

/**
 * YouTube's json3 subtitle format → plain text with one "[m:ss] …" line per sentence or so (decision Y5),
 * which is what the extraction prompt reads timestamps from. Caption fragments are short (often a few
 * words of automatic captions), so they are joined until a sentence ends, the line gets long, or too much
 * time has passed since it started.
 */
public final class Json3Transcript {

    static final int MAX_LINE_CHARS = 60;
    static final long MAX_LINE_MS = 20_000;

    private Json3Transcript() {
    }

    public record Line(long startMs, String text) {
    }

    public static List<Line> lines(JsonNode json3) {
        List<Line> lines = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        long currentStart = 0;
        String previous = null;

        for (JsonNode event : json3.path("events")) {
            if (!event.has("segs")) {
                continue;
            }
            StringBuilder piece = new StringBuilder();
            for (JsonNode seg : event.path("segs")) {
                piece.append(seg.path("utf8").asText(""));
            }
            // (?U): uploaded subtitles often contain non-breaking spaces, which plain \s misses.
            String text = piece.toString().replaceAll("(?U)\\s+", " ").trim();
            if (text.isEmpty() || text.equals(previous)) {
                continue;
            }
            previous = text;
            long start = event.path("tStartMs").asLong(0);

            if (current.length() > 0 && start - currentStart >= MAX_LINE_MS) {
                lines.add(new Line(currentStart, current.toString()));
                current.setLength(0);
            }
            if (current.length() == 0) {
                currentStart = start;
            } else if (needsSpace(current.charAt(current.length() - 1), text.charAt(0))) {
                current.append(' ');
            }
            current.append(text);
            if (current.length() >= MAX_LINE_CHARS || endsSentence(text)) {
                lines.add(new Line(currentStart, current.toString()));
                current.setLength(0);
            }
        }
        if (current.length() > 0) {
            lines.add(new Line(currentStart, current.toString()));
        }
        return lines;
    }

    public static String format(List<Line> lines) {
        StringBuilder text = new StringBuilder();
        for (Line line : lines) {
            text.append('[').append(timestamp(line.startMs())).append("] ").append(line.text()).append('\n');
        }
        return text.toString();
    }

    /** "2:15" or "1:02:03", the forms ImportService.parseTimestamp reads back. */
    static String timestamp(long ms) {
        long seconds = ms / 1000;
        long hours = seconds / 3600;
        long minutes = (seconds % 3600) / 60;
        long rest = seconds % 60;
        return hours > 0
                ? String.format("%d:%02d:%02d", hours, minutes, rest)
                : String.format("%d:%02d", minutes, rest);
    }

    private static boolean endsSentence(String text) {
        char last = text.charAt(text.length() - 1);
        return "。！？!?.…".indexOf(last) >= 0;
    }

    /** Latin text needs a space between pieces; Chinese, Japanese and full-width punctuation do not. */
    private static boolean needsSpace(char before, char after) {
        return !isWide(before) && !isWide(after);
    }

    private static boolean isWide(char c) {
        return c >= 0x2E80;
    }
}
