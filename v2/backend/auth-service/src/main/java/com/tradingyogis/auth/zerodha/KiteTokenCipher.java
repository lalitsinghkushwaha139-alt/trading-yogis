package com.tradingyogis.auth.zerodha;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class KiteTokenCipher {
    private static final int NONCE_LENGTH = 12;
    private static final int TAG_LENGTH_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();
    private final String keyBase64;

    public KiteTokenCipher(@Value("${app.zerodha.token-encryption-key-base64:}") String keyBase64) {
        this.keyBase64 = keyBase64;
    }

    public String encrypt(String clearText) {
        try {
            byte[] nonce = new byte[NONCE_LENGTH];
            RANDOM.nextBytes(nonce);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(), new GCMParameterSpec(TAG_LENGTH_BITS, nonce));
            byte[] encrypted = cipher.doFinal(clearText.getBytes(StandardCharsets.UTF_8));
            byte[] result = new byte[nonce.length + encrypted.length];
            System.arraycopy(nonce, 0, result, 0, nonce.length);
            System.arraycopy(encrypted, 0, result, nonce.length, encrypted.length);
            return Base64.getEncoder().encodeToString(result);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new IllegalStateException("Could not encrypt the broker session token.", exception);
        }
    }

    public String decrypt(String encryptedText) {
        try {
            byte[] input = Base64.getDecoder().decode(encryptedText);
            if (input.length <= NONCE_LENGTH) throw new IllegalArgumentException("Invalid encrypted token.");
            byte[] nonce = Arrays.copyOfRange(input, 0, NONCE_LENGTH);
            byte[] ciphertext = Arrays.copyOfRange(input, NONCE_LENGTH, input.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(TAG_LENGTH_BITS, nonce));
            return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            throw new IllegalStateException("Could not decrypt the broker token. Check the server encryption key.", exception);
        }
    }

    private SecretKeySpec key() {
        if (keyBase64 == null || keyBase64.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Zerodha token encryption is not configured on the server.");
        }
        try {
            byte[] bytes = Base64.getDecoder().decode(keyBase64);
            if (bytes.length != 32) throw new IllegalArgumentException("Key must decode to 32 bytes.");
            return new SecretKeySpec(bytes, "AES");
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Zerodha token encryption key must be Base64 for exactly 32 random bytes.");
        }
    }
}
