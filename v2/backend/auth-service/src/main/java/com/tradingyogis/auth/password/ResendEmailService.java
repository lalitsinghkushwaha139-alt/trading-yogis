package com.tradingyogis.auth.password;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

@Component
public class ResendEmailService {
    private final String apiKey, from, frontendOrigin;
    private final RestClient restClient = RestClient.create();

    public ResendEmailService(
            @Value("${app.email.resend-api-key:}") String apiKey,
            @Value("${app.email.password-reset-from:}") String from,
            @Value("${app.cors.allowed-origin}") String frontendOrigin) {
        this.apiKey=apiKey; this.from=from; this.frontendOrigin=frontendOrigin;
    }

    public void ensureConfigured() {
        if (apiKey.isBlank() || from.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
                    "Password reset email is not configured yet. Please contact the workspace administrator.");
        }
    }

    public void sendPasswordResetEmail(String recipient, String rawToken) {
        ensureConfigured();
        String resetUrl=frontendOrigin.replaceAll("/+$","")+"/?resetToken="
                +URLEncoder.encode(rawToken, StandardCharsets.UTF_8);
        String html="<div style='font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#211522'>"
                +"<h2>Reset your TRADING YOGIS V2 password</h2>"
                +"<p>We received a request to reset the password for your workspace account.</p>"
                +"<p><a href=\""+resetUrl+"\" style='display:inline-block;padding:12px 20px;background:#e52a82;color:white;text-decoration:none;border-radius:8px'>Reset password</a></p>"
                +"<p>This link expires in 30 minutes and can be used once. If you did not request this, ignore this email.</p>"
                +"<p style='color:#777;font-size:12px'>TRADING YOGIS · Account Security</p></div>";
        String text="Reset your TRADING YOGIS V2 password: "+resetUrl
                +"\nThis link expires in 30 minutes and can be used once. If you did not request this, ignore this email.";
        Map<String,Object> payload=Map.of("from",from,"to",List.of(recipient),
                "subject","Reset your TRADING YOGIS V2 password","html",html,"text",text);
        try {
            restClient.post().uri("https://api.resend.com/emails")
                    .header(HttpHeaders.AUTHORIZATION,"Bearer "+apiKey)
                    .contentType(MediaType.APPLICATION_JSON).body(payload)
                    .retrieve().toBodilessEntity();
        } catch (RestClientException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                    "We could not send the reset email right now. Please try again later.");
        }
    }
}