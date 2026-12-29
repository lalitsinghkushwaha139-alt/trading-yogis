package com.tradingyogis.auth.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.tradingyogis.auth.auth.dto.AuthResponse;
import com.tradingyogis.auth.auth.dto.LoginRequest;
import com.tradingyogis.auth.auth.dto.SignUpRequest;
import com.tradingyogis.auth.refresh.RefreshToken;
import com.tradingyogis.auth.refresh.RefreshTokenRepository;
import com.tradingyogis.auth.user.AppUser;
import com.tradingyogis.auth.user.UserRepository;

@Service
public class AuthService {

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();

    private final UserRepository userRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenService jwtTokenService;
    private final long refreshTokenDays;

    public AuthService(
            UserRepository userRepository,
            RefreshTokenRepository refreshTokenRepository,
            PasswordEncoder passwordEncoder,
            JwtTokenService jwtTokenService,
            @Value("\${app.security.refresh-token-days:14}") long refreshTokenDays) {
        this.userRepository = userRepository;
        this.refreshTokenRepository = refreshTokenRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtTokenService = jwtTokenService;
        this.refreshTokenDays = refreshTokenDays;
    }

    @Transactional
    public AuthSession register(SignUpRequest request) {
        String email = normalizeEmail(request.email());
        if (userRepository.existsByEmailIgnoreCase(email)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
        if (request.password().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be no more than 72 UTF-8 bytes.");
        }

        AppUser user = userRepository.save(new AppUser(email, passwordEncoder.encode(request.password())));
        return issueSession(user);
    }

    @Transactional
    public AuthSession login(LoginRequest request) {
        String email = normalizeEmail(request.email());
        AppUser user = userRepository.findByEmailIgnoreCase(email)
                .orElseThrow(() -> new BadCredentialsException("Email or password is incorrect."));

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new BadCredentialsException("Email or password is incorrect.");
        }
        return issueSession(user);
    }

    @Transactional
    public AuthSession refresh(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new BadCredentialsException("Your session has expired. Please sign in again.");
        }

        RefreshToken stored = refreshTokenRepository.findByTokenHash(hashToken(rawRefreshToken))
                .orElseThrow(() -> new BadCredentialsException("Your session has expired. Please sign in again."));

        Instant now = Instant.now();
        if (stored.getRevokedAt() != null || !stored.getExpiresAt().isAfter(now)) {
            throw new BadCredentialsException("Your session has expired. Please sign in again.");
        }

        AppUser user = userRepository.findById(stored.getUserId())
                .orElseThrow(() -> new BadCredentialsException("Your account is no longer available."));

        // Rotate refresh tokens so a token can only be used once.
        stored.revoke(now);
        refreshTokenRepository.save(stored);
        return issueSession(user);
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        Optional<RefreshToken> stored = refreshTokenRepository.findByTokenHash(hashToken(rawRefreshToken));
        stored.ifPresent(token -> {
            if (token.getRevokedAt() == null) {
                token.revoke(Instant.now());
                refreshTokenRepository.save(token);
            }
        });
    }

    private AuthSession issueSession(AppUser user) {
        byte[] randomBytes = new byte[48];
        SECURE_RANDOM.nextBytes(randomBytes);
        String rawRefreshToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);

        RefreshToken stored = new RefreshToken(
                user.getId(),
                hashToken(rawRefreshToken),
                Instant.now().plus(refreshTokenDays, ChronoUnit.DAYS)
        );
        refreshTokenRepository.save(stored);

        AuthResponse response = new AuthResponse(
                jwtTokenService.createAccessToken(user),
                "Bearer",
                jwtTokenService.expiresInSeconds(),
                new AuthResponse.UserSummary(user.getId(), user.getEmail(), user.getRole())
        );
        return new AuthSession(response, rawRefreshToken);
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase();
    }

    private String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(token.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
        } catch (Exception exception) {
            throw new IllegalStateException("Could not hash the refresh token.", exception);
        }
    }

    public record AuthSession(AuthResponse response, String refreshToken) {
    }
}