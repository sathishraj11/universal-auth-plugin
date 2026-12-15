# universal-auth-plugin

A modular, hexagonal TypeScript authentication plugin for Node.js 20.19 or newer. The core exposes framework-neutral authentication services and ports; adapters provide persistence, email, and OAuth integrations; the Express transport provides HTTP routes, validation, rate limiting, and tenant RBAC.

This repository includes a React setup builder that generates a configuration guide and Express/Prisma starter code for selected authentication options. A working auth-flow demo is available at `/demo`. These browser pages are companion examples; the published package remains an authentication library.

For the product story, client-facing demo script, and implementation boundaries, see the [Product Demo Brief](./PRODUCT_DEMO_BRIEF.md).

For the public Vercel/Render demo deployment, see the [Deployment Guide](./DEPLOYMENT.md).

## Architecture

- **Core:** `AuthService`, `OAuthService`, `CryptoEngine`, domain types, and the `StorageAdapter` port.
- **Adapters:** Prisma and in-memory persistence, Google/GitHub OAuth strategies, and console/Resend email providers.
- **Transport:** Express auth/OAuth routes, request validation, sliding-window rate limiting, and tenant role middleware.

## Exports

| Import | Contents | Optional peer dependencies |
| --- | --- | --- |
| `universal-auth-plugin` | Core services, types, configuration, and errors | None |
| `universal-auth-plugin/adapters/prisma` | `PrismaAdapter` | `@prisma/client` |
| `universal-auth-plugin/transport/express` | Express routers, validation, rate limiting, and `requireTenantRole` | `express`, `zod` |
| `universal-auth-plugin/adapters/oauth` | Google and GitHub OAuth strategies | None |
| `universal-auth-plugin/adapters/email` | Console and Resend email providers | None |

## Quick Start

### Run the API and browser client locally

Install both sets of dependencies. Optionally copy `.env.example` to `.env` for local settings; production secrets must come from a secret manager or deployment environment.

```sh
npm ci
npm ci --prefix web
cp .env.example .env
```

Set `JWT_ACCESS_SECRET` in `.env` to a random value of at least 32 bytes before starting the server:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

In one terminal, start the API:

```sh
npm run dev
```

In a second terminal, start the browser client:

```sh
npm run dev:web
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) for the setup builder, or [http://127.0.0.1:5173/demo](http://127.0.0.1:5173/demo) for the live auth-flow demo. The Vite development server proxies `/api` requests and refresh cookies to the API on port `3000`.

To build both the package and client, then serve the client from the API:

```sh
npm run build:app
npm run db:migrate
npm start
```

Open [http://localhost:3000](http://localhost:3000) for the setup builder, or [http://localhost:3000/demo](http://localhost:3000/demo) for the live auth-flow demo. Local development uses in-memory storage; accounts disappear when the server restarts. Do not use the development server or its fallback secret in production.

For a production deployment, use `npm run db:migrate` before starting the server. The migration creates the PostgreSQL tables and the shared rate-limit bucket.

### Integrate the library into another application

npm test
npm --prefix web test
npm --prefix web run lint
npm run build:app
```sh
npm install universal-auth-plugin @prisma/client@6.12.0 express zod cookie-parser
npm install --save-dev prisma@6.12.0
```

Copy and apply the included Prisma schema, then instantiate the adapter and mount the auth router:

```sh
cp node_modules/universal-auth-plugin/prisma/schema.prisma prisma/schema.prisma
npx prisma db push
npx prisma generate
```

```ts
import express from 'express';
import cookieParser from 'cookie-parser';
import { AuthService, CryptoEngine } from 'universal-auth-plugin';
import { PrismaAdapter } from 'universal-auth-plugin/adapters/prisma';
import { createAuthRouter } from 'universal-auth-plugin/transport/express';

const storage = new PrismaAdapter();
const crypto = new CryptoEngine(process.env.JWT_ACCESS_SECRET!);
const auth = new AuthService(storage, crypto, {
  jwtSecret: process.env.JWT_ACCESS_SECRET!,
  accessTokenExpiry: '15m',
  refreshTokenExpiryDays: 7,
});
const app = express();
app.use(express.json());
app.use(cookieParser());
app.use('/api/auth', createAuthRouter({ authService: auth, crypto }));
```

See the [Client Implementation Runbook](./RUNBOOK.md) for complete server wiring, environment configuration, tenant RBAC, and pre-deployment checks.
