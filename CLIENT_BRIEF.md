# universal-auth-plugin

## B2B Authentication, Ready to Integrate

Deliver secure authentication and tenant-aware authorization without building a custom identity platform from scratch. For a standard Express/Prisma application, the packaged schema and runbook are designed for a first integration in under 10 minutes; bespoke authentication engineering commonly takes weeks.

## Why Teams Choose It

- **Fast time to market:** Ready-to-mount registration, login, refresh, email verification, password reset, and OAuth routes.
- **Hexagonal, replaceable components:** Framework-neutral core ports isolate business rules from transport and persistence. The included Prisma schema targets PostgreSQL; storage and rate-limit interfaces allow other adapters to be introduced without changing the domain services.
- **Practical security controls:** Rotating opaque refresh tokens, Zod request validation, sliding-window limits with `Retry-After`, and tenant RBAC that rechecks live membership. A local k6 verification confirms five invalid login responses are followed by `429` and a positive `Retry-After`; this is a functional rate-limit check, not a capacity benchmark.
- **Tenant-aware authorization:** Organization roles (`OWNER`, `ADMIN`, `MEMBER`) are included in scoped access tokens and enforced against current storage membership.

## Architecture

```mermaid
flowchart LR
    Browser[Companion React Client] --> HTTP[Express Transport\nRoutes, validation, limits, RBAC]
    App[Client Express App] --> HTTP
    HTTP --> Core[Auth Core\nAuthService, OAuthService, CryptoEngine]
    Core --> Port[StorageAdapter Port]
    Port --> Prisma[Prisma Adapter]
    Prisma --> PG[(PostgreSQL)]
    Core --> Email[Email Provider Port]
    Email --> Console[Console / Resend]
```

The application owns its framework and database deployment; the plugin provides reusable auth policy and adapters. Prisma is optional unless the Prisma subpath is used. Express and Zod are optional peers for consumers using the Express transport.

The companion React app under `web/` opens on an auth setup builder. It generates an integration guide and Express/Prisma starter code for selected options; it does not edit a customer's repository or deploy services. The working registration, sign-in, email verification, password reset, refresh, protected profile, and logout demo is available at `/demo`. Neither browser page is part of the published plugin exports.

## Start Here

```sh
npm ci
npm ci --prefix web
npm run dev
```

In a second terminal run `npm run dev:web`, then open `http://127.0.0.1:5173` for the setup builder or `http://127.0.0.1:5173/demo` for the auth-flow demo. The builder currently targets Node.js, Express, PostgreSQL, and Prisma. See the root README and [Client Implementation Runbook](./RUNBOOK.md) for production configuration.

To install the package in a client project:

```sh
npm install universal-auth-plugin @prisma/client@6.12.0 express zod cookie-parser
npm install --save-dev prisma@6.12.0
```

See the [Client Implementation Runbook](./RUNBOOK.md) for schema setup, environment variables, full Express wiring, tenant middleware, and deployment verification.
