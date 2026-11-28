package com.kitchenledger.service;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import com.kitchenledger.config.AppProperties;
import com.kitchenledger.web.error.BadRequestException;
import com.kitchenledger.web.error.NotFoundException;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationInfo;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import javax.sql.DataSource;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/**
 * Whole-library backup: one zip holding an H2 SCRIPT dump plus every uploaded image.
 * See docs/improvement/designs/backup-restore.md for the format and the restore sequence.
 */
@Service
public class BackupService {

    public static final String FORMAT = "kitchen-ledger/backup";
    private static final int FORMAT_VERSION = 1;

    private static final Logger log = LoggerFactory.getLogger(BackupService.class);
    private static final Pattern NAME = Pattern.compile("(auto|manual|pre-restore)-\\d{8}-\\d{6}(-\\d+)?\\.zip");
    private static final DateTimeFormatter STAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss").withZone(ZoneId.systemDefault());

    private static final String MANIFEST_ENTRY = "manifest.json";
    private static final String DATABASE_ENTRY = "database.sql";
    private static final String UPLOADS_PREFIX = "uploads/";

    public enum Kind {
        AUTO("auto"), MANUAL("manual"), PRE_RESTORE("pre-restore");

        private final String prefix;

        Kind(String prefix) {
            this.prefix = prefix;
        }

        static Kind of(String fileName) {
            for (Kind kind : values()) {
                if (fileName.startsWith(kind.prefix + "-")) {
                    return kind;
                }
            }
            throw new IllegalArgumentException(fileName);
        }
    }

    public record BackupInfo(String name, Kind kind, long sizeBytes, Instant createdAt) {
    }

    private final DataSource dataSource;
    private final Flyway flyway;
    private final ImageStorageService imageStorage;
    private final ObjectMapper objectMapper;
    private final Path dir;
    private final Duration autoInterval;
    private final int keep;

    public BackupService(
            DataSource dataSource,
            Flyway flyway,
            ImageStorageService imageStorage,
            ObjectMapper objectMapper,
            AppProperties properties) {
        this.dataSource = dataSource;
        this.flyway = flyway;
        this.imageStorage = imageStorage;
        this.objectMapper = objectMapper;
        this.dir = Paths.get(properties.backup().dir()).toAbsolutePath().normalize();
        this.autoInterval = Duration.ofHours(Math.max(1, properties.backup().autoIntervalHours()));
        this.keep = Math.max(1, properties.backup().keep());
    }

    public List<BackupInfo> list() {
        if (!Files.isDirectory(dir)) {
            return List.of();
        }
        try (Stream<Path> files = Files.list(dir)) {
            return files
                    .filter(path -> NAME.matcher(path.getFileName().toString()).matches())
                    .map(this::info)
                    .sorted(Comparator.comparing(BackupInfo::createdAt).reversed())
                    .toList();
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    public synchronized BackupInfo create(Kind kind) {
        Path sql = null;
        try {
            Files.createDirectories(dir);
            sql = Files.createTempFile("kl-backup-", ".sql");
            try (Connection connection = dataSource.getConnection();
                 Statement statement = connection.createStatement()) {
                statement.execute("SCRIPT TO '" + sqlLiteral(sql) + "' CHARSET 'UTF-8'");
            }

            Path target = uniqueTarget(kind);
            Path partial = target.resolveSibling(target.getFileName() + ".part");
            int images = 0;
            try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(partial))) {
                zip.putNextEntry(new ZipEntry(DATABASE_ENTRY));
                Files.copy(sql, zip);
                zip.closeEntry();

                for (Map.Entry<String, Path> image : storedImages(imageStorage.root()).entrySet()) {
                    zip.putNextEntry(new ZipEntry(UPLOADS_PREFIX + image.getKey()));
                    Files.copy(image.getValue(), zip);
                    zip.closeEntry();
                    images++;
                }

                zip.putNextEntry(new ZipEntry(MANIFEST_ENTRY));
                zip.write(objectMapper.writerWithDefaultPrettyPrinter().writeValueAsBytes(manifest(images)));
                zip.closeEntry();
            }
            Files.move(partial, target, StandardCopyOption.REPLACE_EXISTING);

            if (kind == Kind.AUTO) {
                prune();
            }
            log.info("Created {} backup {} ({} images)", kind, target.getFileName(), images);
            return info(target);
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not write the backup", ex);
        } catch (SQLException ex) {
            throw new IllegalStateException("Could not export the database", ex);
        } finally {
            deleteQuietly(sql);
        }
    }

    public Path resolve(String name) {
        if (name == null || !NAME.matcher(name).matches()) {
            throw new NotFoundException("Backup not found");
        }
        Path path = dir.resolve(name).normalize();
        if (!path.startsWith(dir) || !Files.isRegularFile(path)) {
            throw new NotFoundException("Backup not found");
        }
        return path;
    }

    public void delete(String name) {
        try {
            Files.delete(resolve(name));
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not delete the backup", ex);
        }
    }

    public void restore(String name) {
        restoreArchive(resolve(name));
    }

    public void restore(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new BadRequestException("Choose a backup .zip file first");
        }
        Path upload = null;
        try {
            upload = Files.createTempFile("kl-restore-upload-", ".zip");
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, upload, StandardCopyOption.REPLACE_EXISTING);
            }
            restoreArchive(upload);
        } catch (IOException ex) {
            throw new UncheckedIOException("Could not read the uploaded backup", ex);
        } finally {
            deleteQuietly(upload);
        }
    }

    /** Takes an automatic backup when the newest one is older than the configured interval. */
    @EventListener(ApplicationReadyEvent.class)
    @Scheduled(fixedDelayString = "PT1H", initialDelayString = "PT1H")
    public void autoBackupIfDue() {
        try {
            Instant threshold = Instant.now().minus(autoInterval);
            boolean due = list().stream()
                    .filter(backup -> backup.kind() == Kind.AUTO)
                    .findFirst()
                    .map(latest -> latest.createdAt().isBefore(threshold))
                    .orElse(true);
            if (due) {
                create(Kind.AUTO);
            }
        } catch (RuntimeException ex) {
            log.warn("Automatic backup failed", ex);
        }
    }

    private synchronized void restoreArchive(Path archive) {
        Path work = null;
        try {
            work = Files.createTempDirectory("kl-restore-");
            Path sql = extract(archive, work);

            create(Kind.PRE_RESTORE);

            try (Connection connection = dataSource.getConnection();
                 Statement statement = connection.createStatement()) {
                statement.execute("DROP ALL OBJECTS");
                statement.execute("RUNSCRIPT FROM '" + sqlLiteral(sql) + "' CHARSET 'UTF-8'");
            }
            // A backup from an older release is brought up to the current schema.
            flyway.migrate();

            replaceUploads(work.resolve("uploads"));
            log.info("Restored backup {}", archive.getFileName());
        } catch (IOException ex) {
            throw new UncheckedIOException("Restore failed", ex);
        } catch (SQLException ex) {
            throw new IllegalStateException(
                    "Restore failed while loading the database. Restore the newest pre-restore backup to roll back.", ex);
        } finally {
            deleteRecursively(work);
        }
    }

    /** Unpacks only the entries we understand; anything else (or any path trick) is ignored. */
    private Path extract(Path archive, Path work) throws IOException {
        Path sql = work.resolve(DATABASE_ENTRY);
        Path uploads = work.resolve("uploads");
        Files.createDirectories(uploads);
        boolean hasSql = false;
        JsonNode manifest = null;

        try (ZipInputStream zip = new ZipInputStream(Files.newInputStream(archive))) {
            ZipEntry entry;
            while ((entry = zip.getNextEntry()) != null) {
                String name = entry.getName();
                if (entry.isDirectory()) {
                    continue;
                }
                if (name.equals(MANIFEST_ENTRY)) {
                    manifest = objectMapper.readTree(zip.readAllBytes());
                } else if (name.equals(DATABASE_ENTRY)) {
                    Files.copy(zip, sql, StandardCopyOption.REPLACE_EXISTING);
                    hasSql = true;
                } else if (name.startsWith(UPLOADS_PREFIX)
                        && ImageStorageService.isValidKey(name.substring(UPLOADS_PREFIX.length()))) {
                    Path target = uploads.resolve(name.substring(UPLOADS_PREFIX.length())).normalize();
                    Files.createDirectories(target.getParent());
                    Files.copy(zip, target, StandardCopyOption.REPLACE_EXISTING);
                }
            }
        } catch (IOException | JacksonException ex) {
            throw new BadRequestException("That file is not a readable .zip archive");
        }

        if (manifest == null || !FORMAT.equals(manifest.path("format").asString(null)) || !hasSql) {
            throw new BadRequestException("That file is not a Kitchen Ledger backup");
        }
        if (manifest.path("version").asInt(0) > FORMAT_VERSION) {
            throw new BadRequestException("That backup was made by a newer version of Kitchen Ledger");
        }
        return sql;
    }

    private void replaceUploads(Path source) throws IOException {
        Path root = imageStorage.root();
        for (Path existing : storedImages(root).values()) {
            Files.deleteIfExists(existing);
        }
        for (Map.Entry<String, Path> image : storedImages(source).entrySet()) {
            Path target = root.resolve(image.getKey());
            Files.createDirectories(target.getParent());
            Files.copy(image.getValue(), target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    /** Maps image key ("ab/....jpg") to file for every valid image under a root. */
    private static Map<String, Path> storedImages(Path root) throws IOException {
        Map<String, Path> images = new LinkedHashMap<>();
        if (!Files.isDirectory(root)) {
            return images;
        }
        try (Stream<Path> files = Files.walk(root)) {
            for (Path file : files.filter(Files::isRegularFile).sorted().toList()) {
                String key = root.relativize(file).toString().replace('\\', '/');
                if (ImageStorageService.isValidKey(key)) {
                    images.put(key, file);
                }
            }
        }
        return images;
    }

    private Map<String, Object> manifest(int imageCount) {
        Map<String, Object> manifest = new LinkedHashMap<>();
        manifest.put("format", FORMAT);
        manifest.put("version", FORMAT_VERSION);
        manifest.put("createdAt", Instant.now().toString());
        MigrationInfo current = flyway.info().current();
        manifest.put("schemaVersion", current == null ? null : current.getVersion().getVersion());
        manifest.put("imageCount", imageCount);
        return manifest;
    }

    private void prune() throws IOException {
        List<BackupInfo> autos = new ArrayList<>(list().stream().filter(b -> b.kind() == Kind.AUTO).toList());
        for (BackupInfo stale : autos.subList(Math.min(keep, autos.size()), autos.size())) {
            Files.deleteIfExists(dir.resolve(stale.name()));
        }
    }

    private Path uniqueTarget(Kind kind) {
        String base = kind.prefix + "-" + STAMP.format(Instant.now());
        Path target = dir.resolve(base + ".zip");
        int suffix = 2;
        while (Files.exists(target)) {
            target = dir.resolve(base + "-" + suffix++ + ".zip");
        }
        return target;
    }

    private BackupInfo info(Path path) {
        try {
            String name = path.getFileName().toString();
            return new BackupInfo(name, Kind.of(name), Files.size(path), Files.getLastModifiedTime(path).toInstant());
        } catch (IOException ex) {
            throw new UncheckedIOException(ex);
        }
    }

    private static String sqlLiteral(Path path) {
        return path.toAbsolutePath().toString().replace("'", "''");
    }

    private static void deleteQuietly(Path path) {
        if (path == null) {
            return;
        }
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {
            // Temp files are cleaned by the OS eventually.
        }
    }

    private static void deleteRecursively(Path root) {
        if (root == null || !Files.exists(root)) {
            return;
        }
        try (Stream<Path> paths = Files.walk(root)) {
            paths.sorted(Comparator.reverseOrder()).forEach(BackupService::deleteQuietly);
        } catch (IOException ignored) {
            // Best effort: leftovers live in the OS temp directory.
        }
    }
}
