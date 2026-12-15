# Universal Auth — Product and Client Demo Brief

## The product in one sentence

Universal Auth is a reusable authentication foundation for people and teams building applications: it handles common identity plumbing so builders can spend more time on the experience and less time reinventing sign-in.

## The problem we solve

AI coding tools have made it much easier to turn an idea into a website or an app. But a working screen is not the same as a trustworthy application. The moment an app has accounts, its builder must think through password storage, account recovery, email verification, session expiry and revocation, abuse controls, and—when there are teams—who can access which organization.

For a solo maker or small team, each of these can become a separate source of bugs and delays. Copying an authentication snippet or asking an AI to generate one does not automatically make the result safe, maintainable, or appropriate for production.

Universal Auth gives application builders a tested, modular starting point for those recurring flows. Its setup builder lets a user choose supported auth options and download a generated integration guide and starter server code. It helps reduce the amount of authentication logic they must design from scratch; it does not remove the need to integrate, configure, test, and operate their application responsibly.

## Who it helps

- **Solo founders and indie makers** who want to validate an idea without spending their first weeks rebuilding account infrastructure.
- **Small businesses and community builders** adding member accounts to a service, portal, or internal tool.
- **Students and first-time developers** learning how to add authentication without treating a copied code sample as a complete security plan.
- **Agencies and product teams** that want a reusable authentication component across Node.js applications.
- **AI-assisted builders** who can use an AI tool to create application features, while using a consistent auth foundation for identity and sessions.

Non-technical users still need an app-building environment or implementation help to integrate a library. Universal Auth is not a no-code app builder and does not automatically secure arbitrary AI-generated code.

## What the product provides

- Registration and sign-in, password hashing, email verification, password reset, and protected profile access.
- Rotating opaque refresh sessions, HTTP-only refresh-cookie support for the browser example, and per-session or all-session logout.
- Express routes with request validation and configurable rate-limit storage.
- Google and GitHub OAuth strategies when the host application configures provider credentials and callback URLs.
- Optional tenant-aware roles (`OWNER`, `ADMIN`, `MEMBER`) with live membership checks in protected routes.
- A replaceable storage port, an in-memory adapter for local development, and a Prisma adapter for PostgreSQL deployments.
- A browser-based setup builder that generates a starter guide and code for the supported Express/Prisma stack.
- A companion React auth demo at `/demo` that exercises the main email/password account lifecycle.

## Client demo: 5-minute walkthrough

### Opening (30 seconds)

> “AI can help more people build useful applications. Authentication is still easy to get wrong and expensive to repeatedly rebuild. Universal Auth gives builders a reusable foundation for account and session flows, so they can focus on what makes their app valuable.”

### Walkthrough

1. **Open the setup builder.** Enter an app name, choose Google/GitHub OAuth if needed, set token lifetimes, and optionally include tenant roles.
2. **Review the generated output.** Inspect the environment template and Express server integration. Explain that secrets are placeholders and no data leaves the browser.
3. **Download the setup guide.** Show that it is a starter recipe the app team adapts—not a remote deployment or automatic repository edit.
4. **Open `/demo`.** Point out that the browser client is a working example connected to the Express API, not a mockup.
5. **Create a disposable demo account and sign in.** Show the protected profile, refresh, and sign-out controls. Never enter client credentials or personal information.
6. **Close with the integration story.** The app team keeps ownership of its product, database, and deployment; Universal Auth supplies reusable auth services, adapters, Express routes, and generated starting code.

### Demo setup

From the repository root, install dependencies and run the API and browser client in separate terminals:

```sh
npm ci
npm ci --prefix web
npm run dev
npm run dev:web
```

Open `http://127.0.0.1:5173` for the setup builder and `http://127.0.0.1:5173/demo` for the live auth flow. Local development uses in-memory storage, so demo accounts disappear when the API restarts. For an external client demo, use a dedicated HTTPS environment with disposable accounts; do not expose a developer machine or use real customer credentials.

Email verification and password-reset tokens in local development are delivered through the console email provider. If demonstrating those flows, use a disposable account and keep the development console private. The auth demo does not currently include Google/GitHub sign-in buttons or tenant-management screens; those capabilities are configured through the setup builder and integrated through the backend/API. The setup builder currently generates for Express, TypeScript, PostgreSQL, and Prisma only. It downloads starter instructions and code; it does not edit a user's project, provision a database, or deploy an application.

## How it fits together

```mermaid
flowchart LR
    Builder[App builder or product team] --> UI[Their application UI]
    UI --> Routes[Universal Auth Express routes]
    Routes --> Core[Framework-neutral auth core]
    Core --> Store[Storage adapter]
    Store --> DB[(PostgreSQL via Prisma)]
    Core --> Email[Email provider]
    Routes --> OAuth[Optional Google / GitHub OAuth]
```

The package is a component that an application integrates; it is not a hosted identity service. The included browser app is an example/demo client, and is separate from the published library exports.

## Product boundaries and honest claims

- The project provides practical security controls and secure-by-default patterns, but it is **not a security certification, compliance guarantee, or substitute for an application security review**.
- The browser client demonstrates email/password flows. OAuth and tenant/role authorization are available at the backend integration layer, not as complete screens in this demo.
- The default rate-limit store is in-memory. A multi-instance deployment needs a shared `RateLimitStore` implementation.
- Production operation requires the host team to configure PostgreSQL, HTTPS, strong secrets, email delivery, provider credentials where applicable, monitoring, backups, and deployment controls.
- The host application remains responsible for authorization decisions on its business data and for protecting every relevant route.
- No claim is made here about regulatory certification, penetration-test status, guaranteed setup time, or a zero-configuration production deployment.

## A sensible next step with a prospective client

Run a short discovery session around one application the client is building. Confirm its stack, account types, sign-in methods, email provider, tenancy model, hosting target, and data sensitivity. Then scope a small integration pilot with observable acceptance checks:

- Registration, verification, login, reset, refresh, and logout work end to end.
- Expired or revoked sessions cannot continue to access protected routes.
- Tenant-scoped access is denied across organizations and for insufficient roles.
- Secrets are managed outside source control, and production email and shared rate-limit storage are configured where needed.
- The client team can maintain the integration and understands what remains their responsibility.

**Closing message:** Build the product your users came for. Start with a reusable auth foundation, and make the security and deployment decisions deliberately.
