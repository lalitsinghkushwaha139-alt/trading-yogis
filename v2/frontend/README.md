# Trading Yogis V2 — Frontend

React 19 + TypeScript + Vite + Apollo Client.

## Local development

1. Install Node.js 22 or newer.
2. Copy .env.example to .env.local.
3. Start the Spring Boot auth service on port 8080.
4. Run these commands:

~~~powershell
npm install
npm run dev
~~~

Open http://localhost:5173.

Vite proxies /api and /graphql to the local Spring Boot service. The access JWT is kept in memory; the refresh token is an HttpOnly cookie and is never readable by React.