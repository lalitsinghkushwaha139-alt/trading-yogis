# V2 Phase 1 Architecture

## Request flow

Browser (React + Apollo Client)
  -> Spring Boot Auth Service
     -> REST auth endpoints for register/login/refresh/logout
     -> GraphQL endpoint for authenticated application queries
     -> Spring Security validates signed access JWT
     -> PostgreSQL stores users and hashed refresh tokens

## Phase 1 deployment units

- web: static React application, intended for Vercel.
- auth-service: Spring Boot container, intended for a container host.
- postgres: managed PostgreSQL in production; Docker Compose for local development.

## Boundaries for future services

- user-service: profile and account preferences.
- trading-journal-service: manual trades and attachments.
- zerodha-service: Kite Connect OAuth flow, encrypted broker tokens, fills and snapshots.
- market-data-service: authorised OHLCV and market instruments.
- analytics-service: FIFO matching, P&L metrics and performance aggregates.
- ai-analyst-service: report generation, persistence and user-specific AI history.

For the initial release, the Auth Service also exposes the authenticated GraphQL endpoint. As the domain services are added, GraphQL will evolve into a dedicated API composition/BFF layer. The first release intentionally avoids splitting services before there is enough business functionality to justify the operational cost.