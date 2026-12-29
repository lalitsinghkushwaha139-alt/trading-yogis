# TRADING YOGIS V2

V2 is isolated under `v2/` and on dedicated Git branches. The V1 app at the repository root remains unchanged.

## Phase 1 — Foundation
- React 19 + TypeScript + Vite.
- Spring Boot 4.2 / Java 21 authentication service.
- Email/password registration, BCrypt, JWT access token and rotating HttpOnly refresh cookie.
- PostgreSQL schema and Flyway migrations.
- GraphQL session verification.

## Phase 3 — Zerodha read-only integration
- Server-side Kite Connect v3 login flow with a five-minute, one-time OAuth state.
- Broker API secret and access token stay on the backend.
- AES-256-GCM encryption for persisted Kite access tokens.
- Per-user broker connection and saved sync snapshots.
- Fetch orders, executed trades, net/day positions and holdings.
- Session expiry tracked to the documented 6 AM IST expiry.
- Read-only in this phase: no order placement, modification or cancellation.

## Phase 4 — Trading intelligence
- The V2 dashboard, broker-execution journal, analytics and trade-coach views use actual Zerodha snapshots.
- Portfolio auto-sync runs every 60 seconds during weekday Indian cash-market hours while the V2 browser tab is visible.
- The backend refreshes one latest snapshot per IST trading day instead of inserting a duplicate row on every auto-sync.
- P&L thresholds and browser alerts are evaluated from the broker's returned position data; alert thresholds are stored in that browser for the signed-in account.
- Trade-coach signals are locally calculated from executed trades. The UI can copy the verified trade context for a deeper ChatGPT review; it does not pretend that a paid LLM is running inside the app.
- This phase does not place, modify or cancel orders, and browser notifications require the app to remain open.

### Market-data entitlement
The free Kite Connect Personal plan provides order and portfolio access but not live market quotes or historical candles. True tick-by-tick quotes over Kite WebSockets require the paid Kite Connect plan. Phase 4 therefore labels its 60-second portfolio polling separately from live quote streaming.

## Backend environment variables

Set these as encrypted environment variables in the Vercel backend project only. Never commit or share the values:
- `KITE_API_KEY`
- `KITE_API_SECRET`
- `KITE_REDIRECT_URI`
- `KITE_TOKEN_ENCRYPTION_KEY_BASE64`

Set the Kite Developer Console redirect URL to the exact same value as `KITE_REDIRECT_URI`:
`https://trading-yogis-v2-api.vercel.app/api/brokers/zerodha/callback`

The encryption key must be 32 cryptographically random bytes, Base64 encoded. Keep it unchanged while encrypted sessions exist. Key rotation requires re-encrypting saved tokens first.

## API endpoints

Authenticated:
- `POST /api/brokers/zerodha/connect`
- `GET /api/brokers/zerodha/status`
- `POST /api/brokers/zerodha/sync`
- `GET /api/brokers/zerodha/latest`
- `DELETE /api/brokers/zerodha`

Public callback protected by an expiring, single-use state:
- `GET /api/brokers/zerodha/callback`

## Kite Connect plan limits

The free Personal plan supports account/portfolio API access such as orders, trades, positions and holdings. Live WebSocket quotes and historical candles require the paid plan. Phase 3 does not claim streaming quotes.

## Safety

The backend never exposes Kite API secrets or access tokens to the browser. All connection and sync endpoints derive the V2 user ID from the validated JWT. The V1 production app and its tables remain separate.
