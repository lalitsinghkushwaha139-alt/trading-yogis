package com.tradingyogis.auth.zerodha;

import java.net.URI;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/brokers/zerodha")
public class KiteController {
    private final KiteService kiteService;
    public KiteController(KiteService kiteService) { this.kiteService = kiteService; }

    @PostMapping("/connect")
    public ConnectResponse connect(@AuthenticationPrincipal Jwt jwt) {
        return new ConnectResponse(kiteService.createLoginUrl(userId(jwt)));
    }

    @GetMapping("/callback")
    public ResponseEntity<Void> callback(
            @RequestParam(required = false) String status,
            @RequestParam(required = false, name = "request_token") String requestToken,
            @RequestParam(required = false) String state) {
        boolean connected = false;
        if ("success".equalsIgnoreCase(status) && state != null && requestToken != null) {
            try {
                kiteService.completeLogin(state, requestToken);
                connected = true;
            } catch (RuntimeException ignored) {
                connected = false;
            }
        }
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(URI.create(kiteService.frontendResultUrl(connected))).build();
    }

    @GetMapping("/status")
    public KiteService.KiteStatus status(@AuthenticationPrincipal Jwt jwt) {
        return kiteService.status(userId(jwt));
    }

    @PostMapping("/sync")
    public KiteService.KiteSnapshot sync(@AuthenticationPrincipal Jwt jwt) {
        return kiteService.sync(userId(jwt));
    }

    @GetMapping("/latest")
    public KiteService.KiteSnapshot latest(@AuthenticationPrincipal Jwt jwt) {
        return kiteService.latest(userId(jwt));
    }

    @DeleteMapping
    public ResponseEntity<Map<String, Boolean>> disconnect(@AuthenticationPrincipal Jwt jwt) {
        kiteService.disconnect(userId(jwt));
        return ResponseEntity.ok(Map.of("disconnected", true));
    }

    private UUID userId(Jwt jwt) { return UUID.fromString(jwt.getSubject()); }
    public record ConnectResponse(String loginUrl) {}
}
