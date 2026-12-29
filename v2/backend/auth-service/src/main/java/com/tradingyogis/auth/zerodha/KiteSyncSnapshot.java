package com.tradingyogis.auth.zerodha;

import java.time.Instant;
import java.util.UUID;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "kite_sync_snapshots")
public class KiteSyncSnapshot {
    @Id private UUID id;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(name = "payload_json", nullable = false, columnDefinition = "text") private String payloadJson;
    @Column(name = "synced_at", nullable = false) private Instant syncedAt;
    protected KiteSyncSnapshot() {}
    public KiteSyncSnapshot(UUID userId, String payloadJson) {
        this.id = UUID.randomUUID(); this.userId = userId; this.payloadJson = payloadJson; this.syncedAt = Instant.now();
    }
    public void refresh(String payloadJson) { this.payloadJson = payloadJson; this.syncedAt = Instant.now(); }
    public Instant getSyncedAt() { return syncedAt; }
    public String getPayloadJson() { return payloadJson; }
}
