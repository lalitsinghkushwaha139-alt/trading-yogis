package com.tradingyogis.auth.zerodha;

import java.time.Instant;
import java.util.UUID;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "kite_connections")
public class KiteConnection {
    @Id private UUID id;
    @Column(name = "user_id", nullable = false, unique = true) private UUID userId;
    @Column(name = "broker_user_id", nullable = false, length = 64) private String brokerUserId;
    @Column(name = "broker_user_name", nullable = false, length = 254) private String brokerUserName;
    @Column(name = "access_token_encrypted", nullable = false, columnDefinition = "text") private String accessTokenEncrypted;
    @Column(name = "token_expires_at", nullable = false) private Instant tokenExpiresAt;
    @Column(name = "connected_at", nullable = false, updatable = false) private Instant connectedAt;
    @Column(name = "updated_at", nullable = false) private Instant updatedAt;
    protected KiteConnection() {}
    public KiteConnection(UUID userId, String brokerUserId, String brokerUserName, String encryptedToken, Instant expiresAt) {
        this.id = UUID.randomUUID(); this.userId = userId; this.brokerUserId = brokerUserId;
        this.brokerUserName = brokerUserName; this.accessTokenEncrypted = encryptedToken;
        this.tokenExpiresAt = expiresAt; this.connectedAt = Instant.now(); this.updatedAt = this.connectedAt;
    }
    public void replaceSession(String brokerUserId, String brokerUserName, String encryptedToken, Instant expiresAt) {
        this.brokerUserId = brokerUserId; this.brokerUserName = brokerUserName;
        this.accessTokenEncrypted = encryptedToken; this.tokenExpiresAt = expiresAt; this.updatedAt = Instant.now();
    }
    public UUID getUserId() { return userId; }
    public String getBrokerUserId() { return brokerUserId; }
    public String getBrokerUserName() { return brokerUserName; }
    public String getAccessTokenEncrypted() { return accessTokenEncrypted; }
    public Instant getTokenExpiresAt() { return tokenExpiresAt; }
}
