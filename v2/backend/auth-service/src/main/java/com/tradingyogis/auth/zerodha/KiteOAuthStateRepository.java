package com.tradingyogis.auth.zerodha;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
public interface KiteOAuthStateRepository extends JpaRepository<KiteOAuthState, UUID> {
    Optional<KiteOAuthState> findByStateHash(String stateHash);
}
