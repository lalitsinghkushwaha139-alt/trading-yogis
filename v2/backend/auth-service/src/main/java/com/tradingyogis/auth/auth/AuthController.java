package com.tradingyogis.auth.auth;

import java.time.Duration;
import java.util.Objects;

import jakarta.validation.Valid;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.tradingyogis.auth.auth.dto.AuthResponse;
import com.tradingyogis.auth.auth.dto.LoginRequest;
import com.tradingyogis.auth.auth.dto.SignUpRequest;
import com.tradingyogis.auth.auth.dto.PasswordForgotRequest;
import com.tradingyogis.auth.auth.dto.PasswordResetRequest;
import com.tradingyogis.auth.password.PasswordResetService;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final PasswordResetService passwordResetService;
    private final String refreshCookieName;
    private final boolean refreshCookieSecure;
    private final String refreshCookieSameSite;
    private final long refreshTokenDays;
    private final String frontendOrigin;

    public AuthController(
            AuthService authService,
            PasswordResetService passwordResetService,
            @Value("${app.security.refresh-cookie.name:TY_REFRESH}") String refreshCookieName,
            @Value("${app.security.refresh-cookie.secure:false}") boolean refreshCookieSecure,
            @Value("${app.security.refresh-cookie.same-site:Lax}") String refreshCookieSameSite,
            @Value("${app.security.refresh-token-days:14}") long refreshTokenDays,
            @Value("${app.cors.allowed-origin}") String frontendOrigin) {
        this.authService = authService;
        this.passwordResetService = passwordResetService;
        this.refreshCookieName = refreshCookieName;
        this.refreshCookieSecure = refreshCookieSecure;
        this.refreshCookieSameSite = refreshCookieSameSite;
        this.refreshTokenDays = refreshTokenDays;
        this.frontendOrigin = frontendOrigin;
    }

    @PostMapping(value = "/register", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<AuthResponse> register(
            @Valid @RequestBody SignUpRequest request,
            @RequestHeader(value = HttpHeaders.ORIGIN, required = false) String origin) {
        assertAllowedOrigin(origin);
        return withSession(authService.register(request));
    }

    @PostMapping(value = "/login", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<AuthResponse> login(
            @Valid @RequestBody LoginRequest request,
            @RequestHeader(value = HttpHeaders.ORIGIN, required = false) String origin) {
        assertAllowedOrigin(origin);
        return withSession(authService.login(request));
    }

    @PostMapping(value = "/password/forgot", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, String>> forgotPassword(
            @Valid @RequestBody PasswordForgotRequest request,
            @RequestHeader(value = HttpHeaders.ORIGIN, required = false) String origin) {
        assertAllowedOrigin(origin);
        passwordResetService.requestPasswordReset(request.email());
        return ResponseEntity.ok(Map.of("message",
                "If an account exists for that email, a password reset link has been sent."));
    }

    @PostMapping(value = "/password/reset", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, String>> resetPassword(
            @Valid @RequestBody PasswordResetRequest request,
            @RequestHeader(value = HttpHeaders.ORIGIN, required = false) String origin) {
        assertAllowedOrigin(origin);
        passwordResetService.resetPassword(request.token(), request.password());
        return ResponseEntity.ok(Map.of("message",
                "Your password has been updated. Sign in with your new password."));
    }

    @PostMapping("/refresh")
    public ResponseEntity<AuthResponse> refresh(
            @CookieValue(name = "TY_REFRESH", required = false) String refreshToken,
            @RequestHeader(value = HttpHeaders.ORIGIN, required = false) String origin) {
        assertAllowedOrigin(origin);
        return withSession(authService.refresh(refreshToken));
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(
            @CookieValue(name = "TY_REFRESH", required = false) String refreshToken,
            @RequestHeader(value = HttpHeaders.ORIGIN, required = false) String origin) {
        assertAllowedOrigin(origin);
        authService.logout(refreshToken);
        ResponseCookie clearCookie = refreshCookie("", Duration.ZERO);
        return ResponseEntity.noContent()
                .header(HttpHeaders.SET_COOKIE, clearCookie.toString())
                .build();
    }

    private ResponseEntity<AuthResponse> withSession(AuthService.AuthSession session) {
        ResponseCookie cookie = refreshCookie(session.refreshToken(), Duration.ofDays(refreshTokenDays));
        return ResponseEntity.ok()
                .header(HttpHeaders.SET_COOKIE, cookie.toString())
                .body(session.response());
    }

    private ResponseCookie refreshCookie(String value, Duration maxAge) {
        return ResponseCookie.from(refreshCookieName, value)
                .httpOnly(true)
                .secure(refreshCookieSecure)
                .sameSite(refreshCookieSameSite)
                .path("/api/auth")
                .maxAge(maxAge)
                .build();
    }

    private void assertAllowedOrigin(String origin) {
        if (origin != null && !Objects.equals(origin, frontendOrigin)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Request origin is not allowed.");
        }
    }
}