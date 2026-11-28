package com.kitchenledger.service.subtitles;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.kitchenledger.service.SourceThumbnailService;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import com.kitchenledger.web.error.UpstreamException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * "Get subtitles" on the Import page (docs/improvement/designs/youtube-subtitles.md): yt-dlp first lists
 * the video's subtitle tracks, {@link TrackChooser} picks one, and yt-dlp then downloads just that track
 * from the saved listing. Only a validated video id reaches the command line, never the pasted link.
 */
@Service
public class SubtitleService {

    private static final Logger log = LoggerFactory.getLogger(SubtitleService.class);

    static final Duration LIST_TIMEOUT = Duration.ofSeconds(90);
    static final Duration DOWNLOAD_TIMEOUT = Duration.ofSeconds(60);
    private static final Duration VERSION_TIMEOUT = Duration.ofSeconds(30);
    private static final Duration UPDATE_TIMEOUT = Duration.ofSeconds(180);
    private static final Pattern REQUEST_ID = Pattern.compile("[A-Za-z0-9-]{1,64}");
    private static final int MAX_MESSAGE_CHARS = 300;

    private final SubtitleSettingsService settings;
    private final ProcessRunner runner;
    private final ObjectMapper objectMapper;
    private final Set<Long> busy = ConcurrentHashMap.newKeySet();

    public SubtitleService(SubtitleSettingsService settings, ProcessRunner runner, ObjectMapper objectMapper) {
        this.settings = settings;
        this.runner = runner;
        this.objectMapper = objectMapper;
    }

    /** For every signed-in user: whether the Import page offers "Get subtitles". */
    public record Status(boolean enabled) {
    }

    /** {@code text} goes into the source box; {@code auto} marks YouTube's automatic captions. */
    public record Subtitles(
            String videoId, String text, String language, String languageLabel, boolean auto, String title,
            String channel, int lineCount) {
    }

    /** The result of "Test" or "Update" in Settings. */
    public record Check(boolean ok, String message) {
    }

    public Status status() {
        return new Status(settings.configured().isPresent());
    }

    public Subtitles fetch(Long ownerId, String url, String requestId) {
        SubtitleSettingsService.Config config = settings.configured().orElseThrow(() -> new NotFoundException(
                "Getting subtitles is not set up. An admin can add yt-dlp under Settings → Subtitles."));
        String videoId = SourceThumbnailService.youTubeVideoId(url)
                .orElseThrow(() -> new BadRequestException("That is not a link to a YouTube video"));
        String cancelKey = ownerId + ":" + requestKey(requestId);
        if (!busy.add(ownerId)) {
            throw new UpstreamException(HttpStatus.CONFLICT,
                    "Already getting subtitles for another video; wait for it or cancel it.");
        }
        Path workDir = null;
        try {
            workDir = Files.createTempDirectory("kl-subs-");
            JsonNode info = listTracks(config, videoId, workDir, cancelKey);
            TrackChooser.Track track = TrackChooser.choose(info, config.languages())
                    .orElseThrow(() -> new UpstreamException(HttpStatus.UNPROCESSABLE_CONTENT,
                            "This video has no subtitles. Paste the text by hand instead."));
            List<Json3Transcript.Line> lines = Json3Transcript.lines(download(config, track, workDir, cancelKey));
            if (lines.isEmpty()) {
                throw new UpstreamException(HttpStatus.UNPROCESSABLE_CONTENT,
                        "The subtitles of this video are empty. Paste the text by hand instead.");
            }
            String title = text(info, "title");
            String channel = text(info, "channel") != null ? text(info, "channel") : text(info, "uploader");
            log.info("Subtitles for {}: {} ({}{}), {} lines", videoId, track.key(), track.label(),
                    track.auto() ? ", automatic" : "", lines.size());
            return new Subtitles(videoId, header(title, channel) + Json3Transcript.format(lines), track.key(),
                    track.label(), track.auto(), title, channel, lines.size());
        } catch (IOException | JacksonException ex) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "Could not read what yt-dlp wrote: " + ex.getMessage());
        } finally {
            busy.remove(ownerId);
            deleteQuietly(workDir);
        }
    }

    /** False when the fetch already finished (or never started). */
    public boolean cancel(Long ownerId, String requestId) {
        return REQUEST_ID.matcher(requestId).matches() && runner.cancel(ownerId + ":" + requestId);
    }

    /** "yt-dlp --version" with the path in the form, saved or not. */
    public Check test(SubtitleSettingsService.Config config) {
        try {
            ProcessRunner.Result result = runIn(List.of(config.ytdlpPath(), "--version"), VERSION_TIMEOUT);
            if (result.exitCode() != 0) {
                return new Check(false, "yt-dlp failed: " + lastLines(result));
            }
            return new Check(true, "yt-dlp " + result.stdout().trim() + " is ready.");
        } catch (UpstreamException ex) {
            return new Check(false, ex.getMessage());
        }
    }

    /** "yt-dlp -U": YouTube changes often, and an old yt-dlp is the usual reason fetching stops working. */
    public Check update() {
        SubtitleSettingsService.Config config = settings.configured().orElseThrow(() -> new NotFoundException(
                "Save the path to yt-dlp first"));
        List<String> command = new ArrayList<>(List.of(config.ytdlpPath(), "--ignore-config", "-U"));
        if (config.proxy() != null) {
            command.addAll(List.of("--proxy", config.proxy()));
        }
        try {
            ProcessRunner.Result result = runIn(command, UPDATE_TIMEOUT);
            return new Check(result.exitCode() == 0, lastLines(result));
        } catch (UpstreamException ex) {
            return new Check(false, ex.getMessage());
        }
    }

    private JsonNode listTracks(SubtitleSettingsService.Config config, String videoId, Path workDir, String cancelKey)
            throws IOException {
        List<String> command = base(config);
        command.addAll(List.of("--no-playlist", "--skip-download", "--write-info-json", "-o", "video",
                "--", "https://www.youtube.com/watch?v=" + videoId));
        ProcessRunner.Result result = runner.run(command, workDir, LIST_TIMEOUT, cancelKey);
        Path infoFile = workDir.resolve("video.info.json");
        if (result.exitCode() != 0 || !Files.exists(infoFile)) {
            throw failure(result);
        }
        return objectMapper.readTree(infoFile.toFile());
    }

    private JsonNode download(SubtitleSettingsService.Config config, TrackChooser.Track track, Path workDir,
            String cancelKey) throws IOException {
        List<String> command = base(config);
        command.addAll(List.of("--load-info-json", "video.info.json", "--skip-download",
                track.auto() ? "--write-auto-subs" : "--write-subs", "--sub-langs", track.key(),
                "--sub-format", "json3", "-o", "sub"));
        ProcessRunner.Result result = runner.run(command, workDir, DOWNLOAD_TIMEOUT, cancelKey);
        Path file = workDir.resolve("sub." + track.key() + ".json3");
        if (!Files.exists(file)) {
            try (Stream<Path> files = Files.list(workDir)) {
                file = files.filter(path -> path.getFileName().toString().endsWith(".json3")).findFirst().orElse(null);
            }
        }
        if (result.exitCode() != 0 || file == null) {
            throw failure(result);
        }
        return objectMapper.readTree(file.toFile());
    }

    private static List<String> base(SubtitleSettingsService.Config config) {
        List<String> command = new ArrayList<>(List.of(config.ytdlpPath(), "--ignore-config", "--no-progress"));
        if (config.proxy() != null) {
            command.addAll(List.of("--proxy", config.proxy()));
        }
        return command;
    }

    private ProcessRunner.Result runIn(List<String> command, Duration timeout) {
        Path workDir = null;
        try {
            workDir = Files.createTempDirectory("kl-ytdlp-");
            return runner.run(command, workDir, timeout, null);
        } catch (IOException ex) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY, "Could not create a temporary folder");
        } finally {
            deleteQuietly(workDir);
        }
    }

    /** yt-dlp's own explanation, e.g. "Sign in to confirm your age" or "Video unavailable". */
    private static UpstreamException failure(ProcessRunner.Result result) {
        String reason = result.stderr().lines()
                .filter(line -> line.startsWith("ERROR:"))
                .reduce((first, second) -> second)
                .map(line -> line.substring("ERROR:".length()).replaceFirst("^\\s*\\[[^\\]]+]\\s*[\\w-]+:\\s*", "").trim())
                .orElseGet(() -> lastLines(result));
        if (reason.length() > MAX_MESSAGE_CHARS) {
            reason = reason.substring(0, MAX_MESSAGE_CHARS) + "…";
        }
        return new UpstreamException(HttpStatus.BAD_GATEWAY,
                "yt-dlp could not get the subtitles" + (reason.isEmpty() ? "." : ": " + reason));
    }

    private static String lastLines(ProcessRunner.Result result) {
        String output = result.stderr().isBlank() ? result.stdout() : result.stderr();
        List<String> lines = output.lines().map(String::trim).filter(line -> !line.isEmpty()).toList();
        String tail = String.join(" ", lines.subList(Math.max(0, lines.size() - 3), lines.size()));
        return tail.length() > MAX_MESSAGE_CHARS ? tail.substring(tail.length() - MAX_MESSAGE_CHARS) : tail;
    }

    /** Gives the extraction model the title and channel, which the subtitles themselves rarely mention. */
    private static String header(String title, String channel) {
        StringBuilder header = new StringBuilder();
        if (title != null) {
            header.append("Video title: ").append(title).append('\n');
        }
        if (channel != null) {
            header.append("Channel: ").append(channel).append('\n');
        }
        return header.length() == 0 ? "" : header.append('\n').toString();
    }

    private static String text(JsonNode node, String key) {
        JsonNode value = node.path(key);
        return value.isString() && !value.asString().isBlank() ? value.asString().trim() : null;
    }

    private static String requestKey(String requestId) {
        if (requestId == null || requestId.isBlank()) {
            return UUID.randomUUID().toString();
        }
        if (!REQUEST_ID.matcher(requestId).matches()) {
            throw new BadRequestException("Invalid request id");
        }
        return requestId;
    }

    private static void deleteQuietly(Path directory) {
        if (directory == null) {
            return;
        }
        try (Stream<Path> paths = Files.walk(directory)) {
            paths.sorted(Comparator.reverseOrder()).forEach(path -> path.toFile().delete());
        } catch (IOException ex) {
            log.warn("Could not delete {}: {}", directory, ex.getMessage());
        }
    }
}
