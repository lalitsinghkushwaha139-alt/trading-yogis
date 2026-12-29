# TRADING YOGIS V2 — Phase 1 Foundation

This is a clean V2 foundation on a separate Git branch and under the v2/ directory. The existing production application at the repository root is intentionally unchanged.

## Phase 1 scope

- React 19 + TypeScript + Vite workspace.
- Apollo Client 4 talking to Spring for GraphQL.
- Spring Boot 4.2 authentication service, Java 21.
- Spring Security JWT resource-server validation.
- Email/password registration and sign-in.
- Short-lived access JWT held in browser memory.
- Rotating opaque refresh token in an HttpOnly cookie; only its SHA-256 hash is stored in PostgreSQL.
- BCrypt password hashing.
- PostgreSQL schema managed by Flyway.
- Docker Compose for local PostgreSQL.

The trading, Zerodha, analytics and AI services are not migrated yet. Those are later phases.

## Prerequisites

Install:
- Java 21 (JDK).
- Maven 3.9 or newer.
- Node.js 22 or newer.
- Docker Desktop.

## Run locally (Windows PowerShell)

### 1. Start PostgreSQL

From the v2 directory:

~~~powershell
docker compose up -d postgres
~~~

The local database listens on localhost:5433. Its development-only credentials are in docker-compose.yml.

### 2. Create a local JWT signing secret

In the same PowerShell window that will run Spring Boot:

~~~powershell
$secretBytes = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(32)
$env:JWT_SECRET_BASE64 = [Convert]::ToBase64String($secretBytes)
$env:FRONTEND_ORIGIN = "http://localhost:5173"
~~~

Keep this secret private. Do not commit it, paste it into chat, or reuse the local development value in production. Each environment must have a different secret.

### 3. Run the Spring Boot auth service

~~~powershell
cd backend/auth-service
mvn spring-boot:run
~~~

The service starts on http://localhost:8080. Flyway creates the identity tables on first startup.

Health endpoint: http://localhost:8080/actuator/health

### 4. Run the React frontend

Open a second PowerShell window:

~~~powershell
cd v2/frontend
Copy-Item .env.example .env.local
npm install
npm run dev
~~~

Open http://localhost:5173, create an account, and sign in.

Vite proxies /api and /graphql to the local Spring Boot service.

## API contract

### Authentication (REST)

- POST /api/auth/register — JSON: email, password.
- POST /api/auth/login — JSON: email, password.
- POST /api/auth/refresh — rotates the HttpOnly refresh cookie and returns a new access JWT.
- POST /api/auth/logout — revokes the refresh token and clears the cookie.

Register/login return an accessToken and basic user profile. The refresh token is never included in JSON.

### Authenticated GraphQL

POST /graphql

~~~graphql
query CurrentUser {
  me { id email role }
  apiStatus
}
~~~

Send the access token in the Authorization: Bearer header. The GraphQL API is protected by Spring Security.

## Production deployment settings

Frontend:
- Deploy v2/frontend as a separate Vercel project with root directory v2/frontend.
- Set VITE_API_BASE_URL to the public backend origin.
- Set VITE_GRAPHQL_URL to /graphql.

Backend container:
- Deploy v2/backend/auth-service/Dockerfile on a container-capable host.
- Configure SPRING_DATASOURCE_URL, SPRING_DATASOURCE_USERNAME and SPRING_DATASOURCE_PASSWORD.
- Configure JWT_SECRET_BASE64 with a new random 32-byte secret.
- Set FRONTEND_ORIGIN to the exact production frontend origin.
- Set REFRESH_COOKIE_SECURE=true and REFRESH_COOKIE_SAME_SITE=None when frontend and backend are on different sites.
- Keep database and signing secrets in the host's secret manager, never in Git.

The backend uses a stateless JWT access-token model. Production HTTPS is required for secure cookies. Configure CORS to the one trusted frontend origin only.

## Security design notes

- Password hashes use BCrypt with work factor 12.
- Access JWT lifetime defaults to 15 minutes.
- Refresh tokens are random, rotated on use, revoked on logout, and stored only as SHA-256 hashes.
- Refresh cookies are HttpOnly and scoped to /api/auth.
- The auth controller checks browser Origin on auth mutations.
- The initial JWT uses HS256 for the Phase 1 single auth-service foundation. Before several independently deployed microservices validate tokens, move to asymmetric signing (for example RS256/EdDSA) and publish a JWKS endpoint so downstream services only need the public key.
- Add rate limiting, email verification, password reset, audit logging, key rotation and security tests before public production launch.

## Data migration

The current production app and Supabase project are not modified by this phase. Existing users, Zerodha fills, manual journal rows and saved AI reports have not been imported into the V2 PostgreSQL database. Data migration and account mapping belong to a later phase.

## Branch

Phase 1 work is isolated in the Git branch: v2-phase-1-foundation.