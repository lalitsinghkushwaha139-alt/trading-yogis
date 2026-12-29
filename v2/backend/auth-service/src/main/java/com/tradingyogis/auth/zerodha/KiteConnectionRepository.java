package com.tradingyogis.auth.zerodha;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
public interface KiteConnectionRepository extends JpaRepository<KiteConnection, UUID> {
    Optional<KiteConnection> findByUserId(UUID userId);
}
