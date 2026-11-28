package com.kitchenledger;

import com.kitchenledger.domain.User;
import com.kitchenledger.repository.UserRepository;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.nio.file.Path;
import java.util.UUID;

/** Boots the full app on a private in-memory H2 database with throwaway upload and backup folders. */
@SpringBootTest
public abstract class IntegrationTestSupport {

    private static final String DATABASE_URL = "jdbc:h2:mem:kl-" + UUID.randomUUID() + ";DB_CLOSE_DELAY=-1";

    @TempDir
    static Path dataDir;

    @Autowired
    protected UserRepository userRepository;

    @DynamicPropertySource
    static void isolate(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> DATABASE_URL);
        registry.add("kitchen-ledger.storage.upload-dir", () -> dataDir.resolve("uploads").toString());
        registry.add("kitchen-ledger.backup.dir", () -> dataDir.resolve("backups").toString());
    }

    protected Long adminId() {
        return userRepository.findByUsernameIgnoreCase("admin").map(User::getId).orElseThrow();
    }
}
