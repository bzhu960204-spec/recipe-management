package com.kitchenledger.service.subtitles;

import com.kitchenledger.web.error.UpstreamException;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** The real runner against a tiny stand-in program run by the current JDK (single-file source launch). */
class ProcessRunnerTest {

    @TempDir
    static Path programDir;

    private static Path program;
    private final ProcessRunner runner = new ProcessRunner();

    @BeforeAll
    static void writeProgram() throws Exception {
        program = programDir.resolve("Fake.java");
        Files.writeString(program, """
                public class Fake {
                    public static void main(String[] args) throws Exception {
                        System.out.write("\\u5b57\\u5e55 ok\\n".getBytes("UTF-8"));
                        System.out.flush();
                        System.err.println("ERROR: [youtube] abc: Video unavailable");
                        Thread.sleep(Long.parseLong(args[0]));
                        System.exit(Integer.parseInt(args[1]));
                    }
                }
                """, StandardCharsets.UTF_8);
    }

    private static List<String> command(long sleepMs, int exitCode) {
        String java = ProcessHandle.current().info().command().orElse("java");
        return List.of(java, program.toString(), String.valueOf(sleepMs), String.valueOf(exitCode));
    }

    @Test
    @DisplayName("returns the exit code and both outputs as UTF-8")
    void runsAndReadsOutput(@TempDir Path workDir) {
        ProcessRunner.Result result = runner.run(command(0, 3), workDir, Duration.ofSeconds(60), null);

        assertThat(result.exitCode()).isEqualTo(3);
        assertThat(result.stdout()).contains("字幕 ok");
        assertThat(result.stderr()).contains("Video unavailable");
    }

    @Test
    @DisplayName("a program that runs too long is ended with a 504; a cancelled one ends at once with a 409")
    void timeoutAndCancel(@TempDir Path workDir) throws Exception {
        assertThatThrownBy(() -> runner.run(command(60_000, 0), workDir, Duration.ofSeconds(3), null))
                .isInstanceOfSatisfying(UpstreamException.class,
                        ex -> assertThat(ex.getStatus()).isEqualTo(HttpStatus.GATEWAY_TIMEOUT));

        CompletableFuture<ProcessRunner.Result> running = CompletableFuture.supplyAsync(
                () -> runner.run(command(60_000, 0), workDir, Duration.ofSeconds(60), "user:req-1"));
        long deadline = System.currentTimeMillis() + 20_000;
        while (!runner.cancel("user:req-1") && System.currentTimeMillis() < deadline) {
            Thread.sleep(50);
        }
        assertThatThrownBy(() -> running.get(10, TimeUnit.SECONDS))
                .hasCauseInstanceOf(UpstreamException.class)
                .hasMessageContaining("Cancelled");
        assertThat(runner.cancel("user:req-1")).isFalse();
    }

    @Test
    @DisplayName("a program that cannot be started is a clear 502")
    void missingProgram(@TempDir Path workDir) {
        assertThatThrownBy(() -> runner.run(List.of(workDir.resolve("no-such-yt-dlp.exe").toString()), workDir,
                Duration.ofSeconds(5), null))
                .isInstanceOfSatisfying(UpstreamException.class, ex -> {
                    assertThat(ex.getStatus()).isEqualTo(HttpStatus.BAD_GATEWAY);
                    assertThat(ex.getMessage()).contains("Could not start");
                });
    }
}
