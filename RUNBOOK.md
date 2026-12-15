# Client Implementation Runbook

This runbook is for a Node.js 20.19+ Express application integrating the unscoped npm package `universal-auth-plugin`.

## 1. Install

```sh
npm install universal-auth-plugin @prisma/client@6.12.0 express zod cookie-parser
npm install --save-dev prisma@6.12.0
```

`@prisma/client`, `express`, and `zod` are optional peers so a consumer only needs the dependencies for the subpaths it imports. `cookie-parser` is needed by the Express refresh-cookie flow.

## 2. Copy the Prisma schema

The published package includes its schema at `prisma/schema.prisma`. Merge it with an existing application schema if that schema already defines overlapping models.

macOS/Linux:

```sh
mkdir -p prisma
cp node_modules/universal-auth-plugin/prisma/schema.prisma prisma/schema.prisma
```

PowerShell:

```powershell
New-Item -ItemType Directory -Force prisma | Out-Null
Copy-Item node_modules/universal-auth-plugin/prisma/schema.prisma prisma/schema.prisma
```

Set `DATABASE_URL` in the application's environment, then create a migration and generate the schema:

```sh
npx prisma migrate dev --name init
npx prisma generate
```

For a deployed environment, apply committed migrations with `npx prisma migrate deploy` instead of using `db push`.

## 3. Configure environment

Keep secrets in your deployment secret manager or an uncommitted `.env` file. Generate independent random secrets of at least 32 bytes for the JWT variables.

| Variable | Example | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://user:password@localhost:5432/auth` | Required by Prisma. |
| `JWT_ACCESS_SECRET` | generated secret | Passed to `CryptoEngine` for access JWT signing. |
| `ACCESS_TOKEN_TTL` | `15m` | `jose` duration string, e.g. `15m` or `1h`. |
| `REFRESH_TOKEN_TTL` | `7d` | Runbook accepts integer `m`, `h`, or `d` values and converts them to the plugin's `refreshTokenExpiryDays`. |
| `RESEND_API_KEY` | `re_...` | Required for production email delivery in the example below. |
| `RESEND_FROM_EMAIL` | `Auth <auth@example.com>` | Verified sender for Resend. |
| `PORT` | `3000` | Optional; defaults to `3000`. |

## 4. Wire Express and Prisma

Save as `src/server.ts`. `ConsoleEmailProvider` is used only in development; production startup requires Resend configuration.

```ts
import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import {
  AuthService,
  CryptoEngine,
} from 'universal-auth-plugin';
import { PrismaAdapter } from 'universal-auth-plugin/adapters/prisma';
import {
  ConsoleEmailProvider,
  ResendEmailProvider,
} from 'universal-auth-plugin/adapters/email';
import {
  authErrorHandler,
  createAuthGuard,
  createAuthRouter,
  InMemoryRateLimitStore,
  requireTenantRole,
} from 'universal-auth-plugin/transport/express';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function refreshTtlDays(value: string): number {
  const match = /^(\d+)(m|h|d)$/.exec(value);
  if (!match) throw new Error('REFRESH_TOKEN_TTL must be an integer followed by m, h, or d.');
  const amount = Number(match[1]);
  if (amount < 1) throw new Error('REFRESH_TOKEN_TTL must be positive.');
  return match[2] === 'd' ? amount : match[2] === 'h' ? amount / 24 : amount / 1440;
}

interface AuthenticatedRequest extends Request {
  user?: { userId: string; email: string };
}

const app = express();
const port = Number(process.env.PORT ?? 3000);
const storageAdapter = new PrismaAdapter();
const accessSecret = requiredEnv('JWT_ACCESS_SECRET');
const crypto = new CryptoEngine(accessSecret);
const emailProvider = process.env.NODE_ENV === 'production'
  ? new ResendEmailProvider(requiredEnv('RESEND_API_KEY'), requiredEnv('RESEND_FROM_EMAIL'))
  : new ConsoleEmailProvider();
const authService = new AuthService(
  storageAdapter,
  crypto,
  {
    jwtSecret: accessSecret,
    accessTokenExpiry: process.env.ACCESS_TOKEN_TTL ?? '15m',
    refreshTokenExpiryDays: refreshTtlDays(process.env.REFRESH_TOKEN_TTL ?? '7d'),
    emailVerificationRequired: true,
  },
  emailProvider
);

app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());

app.use('/api/auth', createAuthRouter({
  authService,
  crypto,
  rateLimitStore: new InMemoryRateLimitStore(),
}));

app.post('/api/organizations', createAuthGuard(crypto), async (req: Request, res: Response, next: NextFunction) => {
  const actor = (req as AuthenticatedRequest).user;
  const name = req.body?.name;
  if (!actor || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ success: false, code: 'VALIDATION_ERROR', message: 'A name is required.' });
    return;
  }
  try {
    const organization = await authService.createOrganization(actor.userId, name);
    res.status(201).json(organization);
  } catch (error) {
    next(error);
  }
});

app.post('/api/organizations/:orgId/access-token', createAuthGuard(crypto), async (req: Request, res: Response, next: NextFunction) => {
  const actor = (req as AuthenticatedRequest).user;
  if (!actor) {
    res.status(401).json({ success: false, message: 'Unauthorized.' });
    return;
  }
  try {
    const accessToken = await authService.issueTenantAccessToken(actor.userId, req.params.orgId);
    res.json({ accessToken });
  } catch (error) {
    next(error);
  }
});

app.get(
  '/api/organizations/:orgId/admin',
  requireTenantRole(crypto, storageAdapter, 'ADMIN'),
  (_req, res) => res.json({ success: true, tenant: res.locals.tenant })
);

app.use(authErrorHandler);
app.listen(port, () => console.log(`Auth server listening on port ${port}`));
```

`requireTenantRole` verifies the access token, checks live membership in the organization, and enforces the minimum role. Use it on each tenant-protected route. The example uses an in-memory limiter; use a shared `RateLimitStore` implementation when deploying multiple application instances.

Login returns both an access token and a `sessionId`; keep the ID with the authenticated client state. The refresh token stays in the HTTP-only cookie, and refresh requests send `{ "sessionId": "..." }`. The ID is not a credential by itself. `POST /api/auth/logout` accepts the session ID and reads the refresh token from the cookie (or an explicit `refreshToken` body field) to revoke that session. `POST /api/auth/logout-all` requires a valid bearer access token and revokes every session for that user.

## 5. Pre-deployment verification

- **Browser client:** Build the companion React client with `npm run build:web`. When using the repository server, `npm run build:app` builds both API and UI and `npm start` serves them on the same origin. For a separate static host, configure a same-origin reverse proxy for `/api`; the refresh-token cookie must remain HTTP-only and same-site.
- **Production server mode:** The repository server uses in-memory storage only outside production. With `NODE_ENV=production`, it requires PostgreSQL `DATABASE_URL`, a `JWT_ACCESS_SECRET` of at least 32 bytes, and Resend sender configuration; it uses the included Prisma adapter and requires email verification by default. Run `npm run db:migrate` before starting the server. Keep the API and UI on one HTTPS origin or configure a carefully scoped same-origin reverse proxy.
- **Reverse proxy:** If behind a proxy, configure Express `trust proxy` for the exact trusted proxy hop count or address range. Do not blindly enable trust for arbitrary clients; client IPs feed rate limiting and session metadata.
- **Refresh rotation:** Smoke-test login and refresh, assert the rotated refresh cookie differs from the original, and confirm replaying the old token invalidates its session. Persist the `sessionId` returned by login and send it with refresh requests; do not expose or store the refresh cookie in client-side JavaScript.
- **Logout:** Verify logout revokes only the matching session and that logout-all requires a valid bearer access token and invalidates every session.
- **Tenant isolation:** Create two organizations and verify a token scoped to one receives `403` for the other. Verify MEMBER access is denied on ADMIN routes, and re-check that a removed or downgraded member loses access.
- **Rate limiting:** Development uses an in-memory limiter and requires a restart to clear it. Production uses the PostgreSQL-backed limiter and supports multiple application instances. Run `k6 run k6-load-test.js` against a clean local server; verify five invalid login responses followed by `429` and a positive `Retry-After` header.
- **Secrets and database:** Confirm production secrets are configured, database migrations/schema are applied, Resend sender identity is verified, and no secret or console-email token appears in logs.
