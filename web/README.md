# Universal Auth browser client

The companion browser client uses React, TypeScript, and Vite. It calls the repository's Express API and keeps access tokens in memory; the refresh token is only used as an HTTP-only cookie and is never read by client JavaScript.

## Local development

From the repository root, start the API in one terminal and the frontend in another:

```sh
npm run dev
npm run dev:web
```

Open `http://127.0.0.1:5173` for the setup builder or `http://127.0.0.1:5173/demo` for the auth-flow demo. Vite proxies `/api` to `http://127.0.0.1:3000`.

## Build and serve

`npm run build:web` builds static assets to `web/dist`. `npm run build:app` builds the package and browser client; `npm start` serves the setup builder, demo, and API on the same origin. Production requires the environment and database configuration in the root [RUNBOOK](../RUNBOOK.md).
