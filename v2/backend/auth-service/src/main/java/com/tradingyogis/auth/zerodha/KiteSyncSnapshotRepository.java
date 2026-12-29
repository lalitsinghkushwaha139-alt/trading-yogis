package com.tradingyogis.auth.zerodha;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
public interface KiteSyncSnapshotRepository extends JpaRepository<KiteSyncSnapshot, UUID> {
    Optional<KiteSyncSnapshot> findTopByUserIdOrderBySyncedAtDesc(UUID userId);
}
