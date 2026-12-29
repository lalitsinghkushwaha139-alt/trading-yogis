package com.tradingyogis.auth.graphql;

import org.springframework.graphql.data.method.annotation.QueryMapping;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Controller;

@Controller
public class MeGraphqlController {

    @QueryMapping
    public CurrentUser me() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof Jwt jwt)) {
            throw new IllegalStateException("A valid JWT session is required.");
        }

        return new CurrentUser(
                jwt.getSubject(),
                jwt.getClaimAsString("email"),
                jwt.getClaimAsString("role")
        );
    }

    @QueryMapping
    public String apiStatus() {
        return "UP";
    }

    public record CurrentUser(String id, String email, String role) {
    }
}