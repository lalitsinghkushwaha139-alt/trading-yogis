package com.tradingyogis.auth.zerodha;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.UriComponentsBuilder;

@Service
public class KiteService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private static final String KITE_API = "https://api.kite.trade";

    private final KiteConnectionRepository connections;
    private final KiteOAuthStateRepository states;
    private final KiteSyncSnapshotRepository snapshots;
    private final KiteTokenCipher cipher;
    private final RestClient client;
    private final JsonMapper mapper;
    private final String apiKey;
    private final String apiSecret;
    private final String redirectUri;
    private final String frontendOrigin;

    public KiteService(
            KiteConnectionRepository connections,
            KiteOAuthStateRepository states,
            KiteSyncSnapshotRepository snapshots,
            KiteTokenCipher cipher,
            JsonMapper mapper,
            @Value("${app.zerodha.api-key:}") String apiKey,
            @Value("${app.zerodha.api-secret:}") String apiSecret,
            @Value("${app.zerodha.redirect-uri:}") String redirectUri,
            @Value("${app.cors.allowed-origin}") String frontendOrigin) {
        this.connections = connections;
        this.states = states;
        this.snapshots = snapshots;
        this.cipher = cipher;
        this.client = RestClient.builder().build();
        this.mapper = mapper;
        this.apiKey = apiKey;
        this.apiSecret = apiSecret;
        this.redirectUri = redirectUri;
        this.frontendOrigin = frontendOrigin;
    }

    public String createLoginUrl(UUID userId) {
        requireKiteConfiguration();
        byte[] random = new byte[32];
        RANDOM.nextBytes(random);
        String state = Base64.getUrlEncoder().withoutPadding().encodeToString(random);
        states.save(new KiteOAuthState(userId, sha256Hex(state), Instant.now().plusSeconds(300)));
        return UriComponentsBuilder.fromUriString("https://kite.zerodha.com/connect/login")
                .queryParam("v", "3")
                .queryParam("api_key", apiKey)
                .queryParam("redirect_params", "state=" + state)
                .build().encode().toUriString();
    }

    public void completeLogin(String state, String requestToken) {
        requireKiteConfiguration();
        if (state == null || state.isBlank() || requestToken == null || requestToken.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Zerodha returned an incomplete login response.");
        }
        KiteOAuthState oauthState = states.findByStateHash(sha256Hex(state))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Zerodha login state is invalid or expired."));
        Instant now = Instant.now();
        if (oauthState.getConsumedAt() != null || !oauthState.getExpiresAt().isAfter(now)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Zerodha login state has expired or was already used.");
        }

        // Consume the short-lived, one-time state before exchanging the request token.
        oauthState.consume(now);
        states.save(oauthState);

        String checksum = sha256Hex(apiKey + requestToken + apiSecret);
        LinkedMultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("api_key", apiKey);
        form.add("request_token", requestToken);
        form.add("checksum", checksum);
        JsonNode data = postForm("/session/token", form);

        String accessToken = requiredText(data, "access_token");
        String brokerUserId = requiredText(data, "user_id");
        String brokerUserName = data.path("user_name").asText(brokerUserId);
        String encrypted = cipher.encrypt(accessToken);
        Instant expiresAt = nextSixAmIndia();

        KiteConnection existing = connections.findByUserId(oauthState.getUserId()).orElse(null);
        if (existing == null) {
            connections.save(new KiteConnection(oauthState.getUserId(), brokerUserId,
                    brokerUserName, encrypted, expiresAt));
        } else {
            existing.replaceSession(brokerUserId, brokerUserName, encrypted, expiresAt);
            connections.save(existing);
        }
    }

    public KiteStatus status(UUID userId) {
        KiteConnection connection = connections.findByUserId(userId).orElse(null);
        KiteSyncSnapshot snapshot = snapshots.findTopByUserIdOrderBySyncedAtDesc(userId).orElse(null);
        if (connection == null) {
            return new KiteStatus(false, null, null, null, snapshot == null ? null : snapshot.getSyncedAt());
        }
        return new KiteStatus(true, connection.getBrokerUserId(), connection.getBrokerUserName(),
                connection.getTokenExpiresAt(), snapshot == null ? null : snapshot.getSyncedAt());
    }

    @Transactional
    public KiteSnapshot sync(UUID userId) {
        KiteConnection connection = connections.findByUserId(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Connect your Zerodha account first."));
        if (!connection.getTokenExpiresAt().isAfter(Instant.now())) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Your Zerodha session has expired. Reconnect to continue.");
        }
        String token = cipher.decrypt(connection.getAccessTokenEncrypted());
        JsonNode orders = getData("/orders", token);
        JsonNode trades = getData("/trades", token);
        JsonNode positions = getData("/portfolio/positions", token);
        JsonNode holdings = getData("/portfolio/holdings", token);

        tools.jackson.databind.node.ObjectNode payload = mapper.createObjectNode();
        payload.set("orders", orders);
        payload.set("trades", trades);
        payload.set("positions", positions);
        payload.set("holdings", holdings);
        try {
            String payloadJson = mapper.writeValueAsString(payload);
            KiteSyncSnapshot latest = snapshots.findTopByUserIdOrderBySyncedAtDesc(userId).orElse(null);
            KiteSyncSnapshot saved;
            LocalDate todayIndia = LocalDate.now(INDIA);
            if (latest != null && LocalDate.ofInstant(latest.getSyncedAt(), INDIA).equals(todayIndia)) {
                latest.refresh(payloadJson);
                saved = snapshots.save(latest);
            } else {
                saved = snapshots.save(new KiteSyncSnapshot(userId, payloadJson));
            }
            return new KiteSnapshot(saved.getSyncedAt(), payload);
        } catch (Exception exception) {
            throw new IllegalStateException("Could not store the Zerodha sync snapshot.", exception);
        }
    }

    public KiteSnapshot latest(UUID userId) {
        KiteSyncSnapshot snapshot = snapshots.findTopByUserIdOrderBySyncedAtDesc(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No Zerodha sync is saved yet."));
        try {
            return new KiteSnapshot(snapshot.getSyncedAt(), mapper.readTree(snapshot.getPayloadJson()));
        } catch (Exception exception) {
            throw new IllegalStateException("The saved Zerodha snapshot could not be read.", exception);
        }
    }

    @Transactional
    public void disconnect(UUID userId) {
        KiteConnection connection = connections.findByUserId(userId).orElse(null);
        if (connection == null) return;
        try {
            String token = cipher.decrypt(connection.getAccessTokenEncrypted());
            client.delete().uri(KITE_API + "/session/token")
                    .header(HttpHeaders.AUTHORIZATION, authorization(token))
                    .header("X-Kite-Version", "3")
                    .retrieve().body(JsonNode.class);
        } catch (Exception ignored) {
            // Remove the local encrypted credential even if the remote session has already expired.
        }
        connections.delete(connection);
    }

    public String frontendResultUrl(boolean connected) {
        return UriComponentsBuilder.fromUriString(frontendOrigin)
                .queryParam("broker", "zerodha")
                .queryParam("connected", connected ? "1" : "0")
                .build().encode().toUriString();
    }

    private JsonNode getData(String path, String token) {
        try {
            JsonNode response = client.get().uri(KITE_API + path)
                    .header(HttpHeaders.AUTHORIZATION, authorization(token))
                    .header("X-Kite-Version", "3")
                    .retrieve().body(JsonNode.class);
            return extractData(response);
        } catch (RestClientResponseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Zerodha API request failed with HTTP " + exception.getStatusCode().value() + ".");
        }
    }

    private JsonNode postForm(String path, LinkedMultiValueMap<String, String> form) {
        try {
            JsonNode response = client.post().uri(KITE_API + path)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .header("X-Kite-Version", "3")
                    .body(form).retrieve().body(JsonNode.class);
            return extractData(response);
        } catch (RestClientResponseException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "Zerodha token exchange failed with HTTP " + exception.getStatusCode().value() + ".");
        }
    }

    private JsonNode extractData(JsonNode response) {
        if (response == null || !"success".equalsIgnoreCase(response.path("status").asText())) {
            String message = response == null ? "" : response.path("message").asText();
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    message.isBlank() ? "Zerodha returned an unsuccessful response." : "Zerodha: " + message);
        }
        return response.path("data");
    }

    private String authorization(String token) { return "token " + apiKey + ":" + token; }

    private String requiredText(JsonNode node, String field) {
        String value = node.path(field).asText();
        if (value == null || value.isBlank() || "null".equals(value)) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Zerodha did not return " + field + ".");
        }
        return value;
    }

    private void requireKiteConfiguration() {
        if (apiKey.isBlank() || apiSecret.isBlank() || redirectUri.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Kite API key, API secret and redirect URL must be configured on the server.");
        }
    }

    private String sha256Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (Exception exception) {
            throw new IllegalStateException("Could not calculate the Zerodha authentication checksum.", exception);
        }
    }

    private Instant nextSixAmIndia() {
        var now = java.time.ZonedDateTime.now(INDIA);
        var expiry = LocalDate.now(INDIA).atTime(6, 0).atZone(INDIA);
        if (!expiry.isAfter(now)) expiry = expiry.plusDays(1);
        return expiry.toInstant();
    }

    public record KiteStatus(boolean connected, String brokerUserId, String brokerUserName,
                             Instant tokenExpiresAt, Instant lastSyncedAt) {}
    public record KiteSnapshot(Instant syncedAt, JsonNode data) {}
}
