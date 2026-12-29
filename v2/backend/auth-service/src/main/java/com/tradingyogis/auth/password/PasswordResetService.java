package com.tradingyogis.auth.password;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import com.tradingyogis.auth.refresh.RefreshToken;
import com.tradingyogis.auth.refresh.RefreshTokenRepository;
import com.tradingyogis.auth.user.AppUser;
import com.tradingyogis.auth.user.UserRepository;

@Service
public class PasswordResetService {
    private static final SecureRandom SECURE_RANDOM=new SecureRandom();
    private final UserRepository userRepository;
    private final PasswordResetTokenRepository resetTokenRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final ResendEmailService emailService;
    private final long ttlMinutes;

    public PasswordResetService(UserRepository userRepository,
            PasswordResetTokenRepository resetTokenRepository,
            RefreshTokenRepository refreshTokenRepository,
            PasswordEncoder passwordEncoder, ResendEmailService emailService,
            @Value("${app.email.password-reset-ttl-minutes:30}") long ttlMinutes) {
        this.userRepository=userRepository; this.resetTokenRepository=resetTokenRepository;
        this.refreshTokenRepository=refreshTokenRepository; this.passwordEncoder=passwordEncoder;
        this.emailService=emailService; this.ttlMinutes=ttlMinutes;
    }

    @Transactional
    public void requestPasswordReset(String rawEmail) {
        emailService.ensureConfigured();
        AppUser user=userRepository.findByEmailIgnoreCase(rawEmail.trim().toLowerCase()).orElse(null);
        if(user==null) return;
        Instant now=Instant.now();
        resetTokenRepository.findAllByUserIdAndUsedAtIsNull(user.getId()).forEach(t->t.markUsed(now));
        byte[] bytes=new byte[32]; SECURE_RANDOM.nextBytes(bytes);
        String token=Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        resetTokenRepository.save(new PasswordResetToken(user.getId(),hashToken(token),
                now.plus(ttlMinutes,ChronoUnit.MINUTES)));
        emailService.sendPasswordResetEmail(user.getEmail(),token);
    }

    @Transactional
    public void resetPassword(String rawToken,String newPassword) {
        if(newPassword.getBytes(StandardCharsets.UTF_8).length>72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Password must be no more than 72 UTF-8 bytes.");
        PasswordResetToken token=resetTokenRepository.lockByTokenHash(hashToken(rawToken))
                .orElseThrow(this::invalidToken);
        Instant now=Instant.now();
        if(token.getUsedAt()!=null || !token.getExpiresAt().isAfter(now)) throw invalidToken();
        AppUser user=userRepository.findById(token.getUserId()).orElseThrow(this::invalidToken);
        user.changePasswordHash(passwordEncoder.encode(newPassword));
        token.markUsed(now);
        List<RefreshToken> active=refreshTokenRepository.findAllByUserIdAndRevokedAtIsNull(user.getId());
        active.forEach(t->t.revoke(now));
        refreshTokenRepository.saveAll(active);
        resetTokenRepository.findAllByUserIdAndUsedAtIsNull(user.getId()).forEach(t->t.markUsed(now));
    }

    private ResponseStatusException invalidToken() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "This password reset link is invalid or expired. Request a new one.");
    }
    private String hashToken(String token) {
        try {
            byte[] hash=MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(hash);
        } catch(Exception e) { throw new IllegalStateException("Could not hash the password reset token.",e); }
    }
}