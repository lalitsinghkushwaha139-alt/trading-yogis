package com.tradingyogis.auth.zerodha;

import java.time.Instant;
import java.util.UUID;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "kite_oauth_states")
public class KiteOAuthState {
    @Id private UUID id;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(name = "state_hash", nullable = false, unique = true, length = 64) private String stateHash;
    @Column(name = "expires_at", nullable = false) private Instant expiresAt;
    @Column(name = "consumed_at") private Instant consumedAt;
    @Column(name = "created_at", nullable = false, updatable = false) private Instant createdAt;
    protected KiteOAuthState() {}
    public KiteOAuthState(UUID userId, String stateHash, Instant expiresAt) {
        this.id = UUID.randomUUID(); this.userId = userId; this.stateHash = stateHash;
        this.expiresAt = expiresAt; this.createdAt = Instant.now();
    }
    public UUID getUserId() { return userId; }
    public Instant getExpiresAt() { return expiresAt; }
    public Instant getConsumedAt() { return consumedAt; }
    public void consume(Instant at) { this.consumedAt = at; }
}
