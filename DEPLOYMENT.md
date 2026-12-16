# Public demo deployment

This deployment publishes the setup builder and auth demo as two services:

- **Vercel:** React frontend and same-origin `/api` proxy
- **Render:** Express API, PostgreSQL, migrations, and shared rate limiting

It is a public demo, not a hosted authentication service for other people's applications. Demo data is disposable and must not be used for real accounts or personal information.

The demo currently disables email verification because it has no verified sending domain. Password-reset email remains unavailable until a verified domain is configured. Enable `EMAIL_VERIFICATION_REQUIRED=true` before treating the deployment as a production identity service.

## Before deployment

You need:

- A Vercel account
- A Render account
- A verified Resend sender
- A Resend API key
- Permission to create a public repository deployment

The Render free tier is suitable only for an evaluation demo:

- The web service sleeps after inactivity.
- The database expires after 30 days.
- The database has no backups.
- The service is not suitable for production customer data.

## Deploy the backend

1. Push this repository to GitHub.
2. In Render, create a Blueprint from the repository and select `render.yaml`.
3. Enter the Resend API key and sender when Render requests them.
4. Confirm the deployment and copy the generated `https://...onrender.com` URL.
5. Verify `https://YOUR-RENDER-SERVICE/api/health` returns `{"success":true,"status":"ok"}`.

Render creates the PostgreSQL database, applies migrations at startup, generates a JWT secret, and runs the API with production settings.

## Deploy the frontend

1. Import the same repository into Vercel.
2. Deploy from `main`.
3. Verify the setup builder loads and `/demo` opens the working auth flow.
4. Register and sign in with a disposable test account.

The repository's `vercel.json` proxies `/api/*` to the deployed Render service URL. If that URL changes, update the destination before deploying the frontend.

Vercel proxies `/api/*` to Render so the browser receives a same-origin refresh cookie.

## Production boundary

Before presenting this as a hosted authentication service, add:

- Customer/workspace provisioning
- API-key or OAuth client issuance
- Tenant-isolated databases or strict tenant identifiers
- Customer-specific allowed origins and callback URLs
- Billing or an explicit free-tier policy
- Audit logs and operational alerting
- Backups and a paid database plan
- Independent security review and incident response

Do not add real customer credentials to the public demo.
