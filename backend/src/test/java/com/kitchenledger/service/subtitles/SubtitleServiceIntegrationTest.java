package com.kitchenledger.service.subtitles;

import com.kitchenledger.IntegrationTestSupport;
import com.kitchenledger.service.AppSettingService;
import com.kitchenledger.service.SourceThumbnailService;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import com.kitchenledger.web.error.UpstreamException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/** The fetch flow with yt-dlp replaced: the fake writes the files yt-dlp would write into the work folder. */
class SubtitleServiceIntegrationTest extends IntegrationTestSupport {

    private static final String INFO = """
            {"id": "dQw4w9WgXcQ", "title": "番茄炒蛋", "channel": "小厨房", "language": "zh",
             "subtitles": {"zh-Hans": [{"ext": "json3", "name": "Chinese (Simplified)"}]},
             "automatic_captions": {"zh-orig": [{"ext": "json3"}]}}""";
    private static final String JSON3 = """
            {"events": [{"tStartMs": 35000, "segs": [{"utf8": "鸡蛋打散。"}]},
                        {"tStartMs": 135000, "segs": [{"utf8": "番茄炒软。"}]}]}""";

    @MockitoBean
    private ProcessRunner runner;

    @Autowired
    private SubtitleService subtitles;

    @Autowired
    private SubtitleSettingsService settings;

    @Autowired
    private AppSettingService appSettings;

    private final List<Path> workDirs = new ArrayList<>();

    @BeforeEach
    void setUp() {
        appSettings.put(SourceThumbnailService.PROXY_SETTING_KEY, "127.0.0.1:7890");
        settings.save(new SubtitleSettingsService.Update("C:\\tools\\yt-dlp.exe", true, null));
    }

    @AfterEach
    void tearDown() {
        settings.save(new SubtitleSettingsService.Update(null, false, null));
        appSettings.put(SourceThumbnailService.PROXY_SETTING_KEY, null);
    }

    /** Answers the listing run with {@code info} and the download run with {@code files}. */
    private void fakeYtDlp(String info, Map<String, String> files, int downloadExit) {
        when(runner.run(anyList(), any(Path.class), any(Duration.class), anyString())).thenAnswer(call -> {
            List<String> command = call.getArgument(0);
            Path workDir = call.getArgument(1);
            workDirs.add(workDir);
            if (command.contains("--write-info-json")) {
                Files.writeString(workDir.resolve("video.info.json"), info, StandardCharsets.UTF_8);
                return new ProcessRunner.Result(0, "", "");
            }
            for (Map.Entry<String, String> file : files.entrySet()) {
                Files.writeString(workDir.resolve(file.getKey()), file.getValue(), StandardCharsets.UTF_8);
            }
            return new ProcessRunner.Result(downloadExit, "", downloadExit == 0 ? "" : "ERROR: [youtube] x: Oops");
        });
    }

    @SuppressWarnings("unchecked")
    private List<List<String>> commands(int count) {
        ArgumentCaptor<List<String>> captor = ArgumentCaptor.forClass(List.class);
        verify(runner, times(count)).run(captor.capture(), any(Path.class), any(Duration.class), anyString());
        return captor.getAllValues();
    }

    @Test
    @DisplayName("lists the tracks, downloads the chosen one and returns timestamped text with title and channel")
    void fetchesUploadedSubtitles() {
        fakeYtDlp(INFO, Map.of("sub.zh-Hans.json3", JSON3), 0);

        SubtitleService.Subtitles result = subtitles.fetch(
                adminId(), "https://youtu.be/dQw4w9WgXcQ?t=42&list=PLx", "req-1");

        assertThat(result.text()).isEqualTo("""
                Video title: 番茄炒蛋
                Channel: 小厨房

                [0:35] 鸡蛋打散。
                [2:15] 番茄炒软。
                """);
        assertThat(result.language()).isEqualTo("zh-Hans");
        assertThat(result.auto()).isFalse();
        assertThat(result.lineCount()).isEqualTo(2);

        List<List<String>> commands = commands(2);
        assertThat(commands.get(0)).startsWith("C:\\tools\\yt-dlp.exe", "--ignore-config")
                .contains("--proxy", "http://127.0.0.1:7890")
                .endsWith("--", "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
        assertThat(commands.get(1)).contains("--load-info-json", "--write-subs", "zh-Hans", "json3")
                .doesNotContain("--write-auto-subs");
        assertThat(workDirs).allMatch(dir -> !Files.exists(dir));
    }

    @Test
    @DisplayName("without uploaded subtitles the spoken-language automatic captions are fetched and marked as such")
    void fetchesAutomaticCaptions() {
        fakeYtDlp(INFO.replace("\"subtitles\": {\"zh-Hans\": [{\"ext\": \"json3\", \"name\": \"Chinese (Simplified)\"}]}",
                "\"subtitles\": {}"), Map.of("sub.zh-orig.json3", JSON3), 0);

        SubtitleService.Subtitles result = subtitles.fetch(adminId(), "https://www.youtube.com/watch?v=dQw4w9WgXcQ", null);

        assertThat(result.auto()).isTrue();
        assertThat(result.language()).isEqualTo("zh-orig");
        assertThat(commands(2).get(1)).contains("--write-auto-subs", "zh-orig");
    }

    @Test
    @DisplayName("no subtitles is a 422 without a download; a yt-dlp error is a 502 with its reason")
    void noSubtitlesAndErrors() {
        fakeYtDlp("{\"language\": \"en\", \"subtitles\": {}, \"automatic_captions\": {\"zh-Hans\": [{}]}}", Map.of(), 0);
        assertThatThrownBy(() -> subtitles.fetch(adminId(), "https://youtu.be/dQw4w9WgXcQ", null))
                .isInstanceOfSatisfying(UpstreamException.class,
                        ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT));
        commands(1);

        fakeYtDlp(INFO, Map.of(), 1);
        assertThatThrownBy(() -> subtitles.fetch(adminId(), "https://youtu.be/dQw4w9WgXcQ", null))
                .isInstanceOfSatisfying(UpstreamException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).endsWith(": Oops");
                });
    }

    @Test
    @DisplayName("a link that is not a YouTube video is a 400 and not set up is a 404, both without running anything")
    void refusals() {
        assertThatThrownBy(() -> subtitles.fetch(adminId(), "https://example.com/watch?v=dQw4w9WgXcQ", null))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> subtitles.fetch(adminId(), "https://youtu.be/x; rm -rf /", null))
                .isInstanceOf(BadRequestException.class);

        settings.save(new SubtitleSettingsService.Update(null, false, null));
        assertThat(subtitles.status().enabled()).isFalse();
        assertThatThrownBy(() -> subtitles.fetch(adminId(), "https://youtu.be/dQw4w9WgXcQ", null))
                .isInstanceOf(NotFoundException.class);
        verify(runner, never()).run(anyList(), any(Path.class), any(Duration.class), anyString());
    }

    @Test
    @DisplayName("languages are validated and saved; the default applies when blank")
    void languageSettings() {
        assertThat(settings.save(new SubtitleSettingsService.Update("yt-dlp", false, "en, ja，zh-Hant")).languages())
                .containsExactly("en", "ja", "zh-Hant");
        assertThat(settings.save(new SubtitleSettingsService.Update("yt-dlp", false, " ")).languages())
                .isEqualTo(SubtitleSettingsService.DEFAULT_LANGUAGES);
        assertThatThrownBy(() -> settings.save(new SubtitleSettingsService.Update("yt-dlp", false, "zh;rm")))
                .isInstanceOf(BadRequestException.class);
    }
}
