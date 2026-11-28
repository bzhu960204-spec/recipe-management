package com.kitchenledger.service.subtitles;

import com.kitchenledger.web.error.UpstreamException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;

/**
 * Runs an external program (yt-dlp) from an argument list, never through a shell. Output goes to files in
 * the working directory rather than pipes, so a chatty program cannot block, and it is read as UTF-8
 * whatever the Windows console code page is. A bean of its own so tests can stand in for yt-dlp.
 */
@Component
public class ProcessRunner {

    private static final int MAX_OUTPUT_CHARS = 20_000;

    private final Map<String, Process> running = new ConcurrentHashMap<>();
    private final Set<String> cancelled = ConcurrentHashMap.newKeySet();

    /** What the program printed, each cut to its last 20,000 characters. */
    public record Result(int exitCode, String stdout, String stderr) {
    }

    /**
     * Waits for the program to finish. A timeout or a {@link #cancel} ends it, together with anything it
     * started (the Windows yt-dlp.exe unpacks itself into a child process), as an UpstreamException.
     */
    public Result run(List<String> command, Path workDir, Duration timeout, String cancelKey) {
        Path stdout = workDir.resolve(".stdout.txt");
        Path stderr = workDir.resolve(".stderr.txt");
        ProcessBuilder builder = new ProcessBuilder(command)
                .directory(workDir.toFile())
                .redirectOutput(stdout.toFile())
                .redirectError(stderr.toFile())
                .redirectInput(ProcessBuilder.Redirect.from(nullDevice()));
        // yt-dlp is Python: have it write UTF-8 whatever the system code page is.
        builder.environment().put("PYTHONUTF8", "1");
        builder.environment().put("PYTHONIOENCODING", "utf-8");

        Process process;
        try {
            process = builder.start();
        } catch (IOException ex) {
            throw new UpstreamException(HttpStatus.BAD_GATEWAY,
                    "Could not start " + command.get(0) + ": " + ex.getMessage());
        }
        if (cancelKey != null) {
            running.put(cancelKey, process);
        }
        try {
            if (!process.waitFor(timeout.toMillis(), TimeUnit.MILLISECONDS)) {
                kill(process);
                throw new UpstreamException(HttpStatus.GATEWAY_TIMEOUT,
                        "yt-dlp did not finish within " + timeout.toSeconds() + " seconds.");
            }
            if (cancelKey != null && cancelled.contains(cancelKey)) {
                throw new UpstreamException(HttpStatus.CONFLICT, "Cancelled.");
            }
            return new Result(process.exitValue(), read(stdout), read(stderr));
        } catch (InterruptedException ex) {
            kill(process);
            Thread.currentThread().interrupt();
            throw new UpstreamException(HttpStatus.CONFLICT, "Cancelled.");
        } finally {
            if (cancelKey != null) {
                running.remove(cancelKey, process);
                cancelled.remove(cancelKey);
            }
        }
    }

    /** Ends a running program; false when there is nothing (any more) to cancel. */
    public boolean cancel(String cancelKey) {
        Process process = running.get(cancelKey);
        if (process == null) {
            return false;
        }
        cancelled.add(cancelKey);
        kill(process);
        return true;
    }

    private static void kill(Process process) {
        process.descendants().forEach(ProcessHandle::destroyForcibly);
        process.destroyForcibly();
        try {
            process.waitFor(5, TimeUnit.SECONDS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }

    private static String read(Path file) {
        try {
            if (!Files.exists(file)) {
                return "";
            }
            // Lenient on purpose: a stray non-UTF-8 byte should not hide the rest of an error message.
            String text = new String(Files.readAllBytes(file), StandardCharsets.UTF_8);
            return text.length() > MAX_OUTPUT_CHARS ? text.substring(text.length() - MAX_OUTPUT_CHARS) : text;
        } catch (IOException ex) {
            return "";
        }
    }

    private static File nullDevice() {
        boolean windows = System.getProperty("os.name", "").toLowerCase(Locale.ROOT).startsWith("windows");
        return new File(windows ? "NUL" : "/dev/null");
    }
}
