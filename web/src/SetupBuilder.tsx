import { useMemo, useState } from 'react';
import './SetupBuilder.css';

type SetupOptions = {
  appName: string;
  google: boolean;
  github: boolean;
  tenantRoles: boolean;
  emailVerification: boolean;
  accessTtl: '15m' | '1h';
  refreshTtl: '7d' | '30d';
};

type SetupTab = 'overview' | 'install' | 'environment' | 'server' | 'tenant';

const initialOptions: SetupOptions = {
  appName: 'My application',
  google: false,
  github: false,
  tenantRoles: false,
  emailVerification: true,
  accessTtl: '15m',
  refreshTtl: '7d',
};

function safeAppName(name: string): string {
  return name.replace(/[\r\n`]/g, ' ').trim().slice(0, 60) || 'My application';
}

function createEnvironment(options: SetupOptions): string {
  const lines = [
    '# Production settings. Keep real secrets in your deployment secret manager.',
    'NODE_ENV=production',
    'PORT=3000',
    'DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/your_database',
    'JWT_ACCESS_SECRET=',
    `ACCESS_TOKEN_TTL=${options.accessTtl}`,
    `REFRESH_TOKEN_TTL=${options.refreshTtl}`,
    `EMAIL_VERIFICATION_REQUIRED=${options.emailVerification}`,
    'RESEND_API_KEY=re_replace_with_your_key',
    'RESEND_FROM_EMAIL=Your App <no-reply@example.com>',
  ];

  if (options.google) {
    lines.push(
      'GOOGLE_CLIENT_ID=',
      'GOOGLE_CLIENT_SECRET=',
      'GOOGLE_REDIRECT_URI=https://your-domain.example/api/auth/google/callback'
    );
  }
  if (options.github) {
    lines.push(
      'GITHUB_CLIENT_ID=',
      'GITHUB_CLIENT_SECRET=',
      'GITHUB_REDIRECT_URI=https://your-domain.example/api/auth/github/callback'
    );
  }

  return lines.join('\n');
}

function createServerCode(options: SetupOptions): string {
  const hasOAuth = options.google || options.github;
  const optionalImports = [
    ...(options.google ? ["import { GoogleOAuthStrategy } from 'universal-auth-plugin/adapters/oauth';"] : []),
    ...(options.github ? ["import { GitHubOAuthStrategy } from 'universal-auth-plugin/adapters/oauth';"] : []),
    ...(options.tenantRoles
      ? ["import { requireTenantRole } from 'universal-auth-plugin/transport/express';"]
      : []),
  ];

  const oauthStrategies = [
    ...(options.google
      ? [
          `if (process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_REDIRECT_URI) {
  oauthStrategies.push(new GoogleOAuthStrategy({
    clientId: requiredEnv('GOOGLE_CLIENT_ID'),
    clientSecret: requiredEnv('GOOGLE_CLIENT_SECRET'),
    redirectUri: requiredEnv('GOOGLE_REDIRECT_URI'),
  }));
}`,
        ]
      : []),
    ...(options.github
      ? [
          `if (process.env.GITHUB_CLIENT_ID || process.env.GITHUB_CLIENT_SECRET || process.env.GITHUB_REDIRECT_URI) {
  oauthStrategies.push(new GitHubOAuthStrategy({
    clientId: requiredEnv('GITHUB_CLIENT_ID'),
    clientSecret: requiredEnv('GITHUB_CLIENT_SECRET'),
    redirectUri: requiredEnv('GITHUB_REDIRECT_URI'),
  }));
}`,
        ]
      : []),
  ].join('\n\n');

  const oauthSetup = hasOAuth
    ? `const oauthStrategies: OAuthStrategy[] = [];
${oauthStrategies}
const oauthService = new OAuthService(storage, crypto, authConfig, oauthStrategies);
`
    : '';

  const tenantRoute = options.tenantRoles
    ? `
app.get(
  '/api/organizations/:orgId/admin',
  requireTenantRole(crypto, storage, 'ADMIN'),
  (_req, res) => res.json({ success: true, tenant: res.locals.tenant })
);
`
    : '';

  return `import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import { AuthService, CryptoEngine${hasOAuth ? ', OAuthService' : ''} } from 'universal-auth-plugin';
${hasOAuth ? "import type { OAuthStrategy } from 'universal-auth-plugin';" : ''}
import { PrismaAdapter } from 'universal-auth-plugin/adapters/prisma';
import { ConsoleEmailProvider, ResendEmailProvider } from 'universal-auth-plugin/adapters/email';
import { authErrorHandler, createAuthGuard, createAuthRouter${hasOAuth ? ', createOAuthRouter' : ''} } from 'universal-auth-plugin/transport/express';
${optionalImports.join('\n')}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(\`Missing required environment variable: \${name}\`);
  return value;
}

function refreshTtlDays(value: string): number {
  const match = /^(\\d+)d$/.exec(value);
  if (!match || Number(match[1]) < 1) throw new Error('REFRESH_TOKEN_TTL must be a positive number of days.');
  return Number(match[1]);
}

const app = express();
const jwtSecret = requiredEnv('JWT_ACCESS_SECRET');
if (Buffer.byteLength(jwtSecret, 'utf8') < 32) throw new Error('JWT_ACCESS_SECRET must be at least 32 bytes.');
requiredEnv('DATABASE_URL');

const storage = new PrismaAdapter();
const crypto = new CryptoEngine(jwtSecret);
const authConfig = {
  jwtSecret,
  accessTokenExpiry: process.env.ACCESS_TOKEN_TTL ?? '${options.accessTtl}',
  refreshTokenExpiryDays: refreshTtlDays(process.env.REFRESH_TOKEN_TTL ?? '${options.refreshTtl}'),
  emailVerificationRequired: process.env.EMAIL_VERIFICATION_REQUIRED !== 'false',
};
const emailProvider = process.env.NODE_ENV === 'production'
  ? new ResendEmailProvider(requiredEnv('RESEND_API_KEY'), requiredEnv('RESEND_FROM_EMAIL'))
  : new ConsoleEmailProvider();
const authService = new AuthService(storage, crypto, authConfig, emailProvider);
${oauthSetup}

app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());
app.use('/api/auth', createAuthRouter({ authService, crypto }));
app.get('/api/protected/example', createAuthGuard(crypto), (_req, res) => res.json({ success: true }));
${options.google || options.github ? "app.use('/api/auth', createOAuthRouter({ oauthService, isProduction: process.env.NODE_ENV === 'production' }));" : ''}
${tenantRoute}
app.use(authErrorHandler);

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be between 1 and 65535.');
app.listen(port, () => console.log(\`Authentication API listening on port \${port}\`));
`;
}

function createOverview(options: SetupOptions): string {
  const providers = [
    'Email and password',
    ...(options.google ? ['Google sign-in'] : []),
    ...(options.github ? ['GitHub sign-in'] : []),
  ];

  return `# ${safeAppName(options.appName)} — authentication setup

## Selected configuration

- Backend: Node.js + Express + TypeScript
- Persistent storage: PostgreSQL via Prisma
- Sign-in: ${providers.join(', ')}
- Email verification: ${options.emailVerification ? 'required' : 'optional'}
- Access token lifetime: ${options.accessTtl}
- Refresh session lifetime: ${options.refreshTtl}
- Tenant roles: ${options.tenantRoles ? 'included in the starter route' : 'not selected'}

## Integration steps

1. Install the dependencies shown in the Install tab.
2. Copy the package Prisma schema into your application's prisma/ folder and set DATABASE_URL.
3. Run the Prisma commands in the Install tab to apply the schema and generate the client.
4. Configure the remaining environment variables. Generate JWT_ACCESS_SECRET with \`node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"\`; keep real secrets out of source control.
5. Add the generated Server code to your application and mount it behind HTTPS in production.
6. Connect your website UI to the /api/auth endpoints and test registration, verification, login, refresh, reset, and logout.

This setup guide does not modify your repository or deploy anything. Review the generated integration, adapt it to your existing app, and complete the production checklist before handling real users.
`;
}

function createTenantCode(): string {
  return `import { requireTenantRole } from 'universal-auth-plugin/transport/express';

app.get(
  '/api/organizations/:orgId/admin',
  requireTenantRole(crypto, storage, 'ADMIN'),
  (_req, res) => res.json({ success: true, tenant: res.locals.tenant })
);

// Create organizations and memberships through AuthService, then issue an
// organization-scoped access token before calling this protected route.
`;
}

function SetupBuilder() {
  const [options, setOptions] = useState<SetupOptions>(initialOptions);
  const [activeTab, setActiveTab] = useState<SetupTab>('overview');
  const [feedback, setFeedback] = useState('');

  const environment = useMemo(() => createEnvironment(options), [options]);
  const serverCode = useMemo(() => createServerCode(options), [options]);
  const overview = useMemo(() => createOverview(options), [options]);
  const installCommands = `npm install universal-auth-plugin @prisma/client@6.12.0 express zod cookie-parser dotenv
npm install --save-dev prisma@6.12.0 tsx typescript @types/express @types/cookie-parser @types/node

# Copy the package Prisma schema into your app's prisma/ folder and set DATABASE_URL, then run:
npx prisma db push
npx prisma generate`;
  const tabs: { id: SetupTab; label: string; content: string }[] = [
    { id: 'overview', label: 'Plan', content: overview },
    { id: 'install', label: 'Install', content: installCommands },
    { id: 'environment', label: '.env', content: environment },
    { id: 'server', label: 'Server', content: serverCode },
    ...(options.tenantRoles
      ? [{ id: 'tenant' as const, label: 'Tenant route', content: createTenantCode() }]
      : []),
  ];
  const selectedTab = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];
  const setupGuide = `${overview}
## Environment

\`\`\`dotenv
${environment}
\`\`\`

## Server integration

\`\`\`ts
${serverCode.trim()}
\`\`\`

${options.tenantRoles ? `## Tenant route\n\n\`\`\`ts\n${createTenantCode().trim()}\n\`\`\`\n` : ''}
## Install

\`\`\`sh
${installCommands}
\`\`\`
`;

  function updateOptions(update: Partial<SetupOptions>) {
    setOptions((current) => ({ ...current, ...update }));
    setFeedback('');
  }

  async function copyCurrentSection() {
    try {
      await navigator.clipboard.writeText(selectedTab.content);
      setFeedback(`${selectedTab.label} section copied.`);
    } catch {
      setFeedback('Clipboard access is unavailable here. Select and copy the generated text.');
    }
  }

  function downloadGuide() {
    const blob = new Blob([setupGuide], { type: 'text/markdown;charset=utf-8' });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = `${safeAppName(options.appName).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-auth-setup.md`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    setFeedback('Your setup guide has been downloaded.');
  }

  return (
    <div className="builder-shell">
      <header className="builder-header">
        <a className="builder-brand" href="/" aria-label="Universal Auth setup builder">
          <span className="builder-brand-mark" aria-hidden="true">U</span>
          <span>universal<span>auth</span></span>
        </a>
        <nav className="builder-nav" aria-label="Main navigation">
          <a href="#setup">Build your setup</a>
          <a className="builder-nav-demo" href="/demo">Try the live auth demo <span aria-hidden="true">↗</span></a>
        </nav>
      </header>

      <main>
        <section className="builder-hero">
          <div className="builder-eyebrow"><span /> AUTH SETUP BUILDER</div>
          <h1>Your app deserves<br /><em>its own auth setup.</em></h1>
          <p>
            Choose the sign-in options your product needs. Get a starter guide and server integration to adapt to your
            website—without starting from a blank page.
          </p>
          <div className="builder-stack-labels" aria-label="Currently supported backend stack">
            <span>Node.js</span><span>Express</span><span>PostgreSQL + Prisma</span>
          </div>
          <div className="builder-boundary">
            <span aria-hidden="true">i</span>
            This builder generates integration files. It does not connect to your repository, provision services, or deploy your app.
          </div>
        </section>

        <section className="builder-workspace" id="setup" aria-label="Configure your authentication">
          <div className="builder-controls">
            <div className="builder-section-heading">
              <span className="builder-step">01</span>
              <div><h2>Configure your setup</h2><p>Choose what your application needs.</p></div>
            </div>

            <label className="builder-field">
              <span>Application name</span>
              <input
                type="text"
                maxLength={60}
                value={options.appName}
                onChange={(event) => updateOptions({ appName: event.target.value })}
                placeholder="My application"
              />
            </label>

            <div className="builder-fixed-stack">
              <div><span>Backend</span><strong>Express + TypeScript</strong></div>
              <div><span>Database</span><strong>PostgreSQL + Prisma</strong></div>
              <small>These are the integration targets currently supported by this starter.</small>
            </div>

            <fieldset className="builder-options">
              <legend>Sign-in methods</legend>
              <div className="builder-option builder-option-fixed">
                <span className="builder-option-check" aria-hidden="true">✓</span>
                <span><strong>Email and password</strong><small>Registration, sign-in, recovery</small></span>
                <span className="builder-included">INCLUDED</span>
              </div>
              <label className="builder-option">
                <input type="checkbox" checked={options.google} onChange={(event) => updateOptions({ google: event.target.checked })} />
                <span className="builder-option-check" aria-hidden="true">{options.google ? '✓' : '+'}</span>
                <span><strong>Google sign-in</strong><small>Requires a Google OAuth client</small></span>
                <span className="builder-optional">OPTIONAL</span>
              </label>
              <label className="builder-option">
                <input type="checkbox" checked={options.github} onChange={(event) => updateOptions({ github: event.target.checked })} />
                <span className="builder-option-check" aria-hidden="true">{options.github ? '✓' : '+'}</span>
                <span><strong>GitHub sign-in</strong><small>Requires a GitHub OAuth app</small></span>
                <span className="builder-optional">OPTIONAL</span>
              </label>
            </fieldset>

            <div className="builder-select-row">
              <label className="builder-field">
                <span>Access token lifetime</span>
                <select value={options.accessTtl} onChange={(event) => updateOptions({ accessTtl: event.target.value === '1h' ? '1h' : '15m' })}>
                  <option value="15m">15 minutes</option>
                  <option value="1h">1 hour</option>
                </select>
              </label>
              <label className="builder-field">
                <span>Refresh session</span>
                <select value={options.refreshTtl} onChange={(event) => updateOptions({ refreshTtl: event.target.value === '30d' ? '30d' : '7d' })}>
                  <option value="7d">7 days</option>
                  <option value="30d">30 days</option>
                </select>
              </label>
            </div>

            <label className="builder-toggle">
              <input type="checkbox" checked={options.emailVerification} onChange={(event) => updateOptions({ emailVerification: event.target.checked })} />
              <span><strong>Require verified email</strong><small>Email delivery uses Resend in production.</small></span>
            </label>
            <label className="builder-toggle">
              <input type="checkbox" checked={options.tenantRoles} onChange={(event) => {
                updateOptions({ tenantRoles: event.target.checked });
                if (event.target.checked) setActiveTab('tenant');
                else if (activeTab === 'tenant') setActiveTab('overview');
              }} />
              <span><strong>Organization roles</strong><small>Include an example route protected by tenant role.</small></span>
            </label>
          </div>

          <section className="builder-output" aria-label="Generated integration">
            <div className="builder-output-head">
              <div>
                <span className="builder-step">02</span>
                <h2>Your generated setup</h2>
                <p>Generated locally from your selections.</p>
              </div>
              <span className="builder-generated-badge"><span /> READY TO REVIEW</span>
            </div>

            <div className="builder-tabs" role="tablist" aria-label="Generated setup files">
              {tabs.map((tab) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={activeTab === tab.id ? 'builder-tab active' : 'builder-tab'}
                  key={tab.id}
                  onClick={() => { setActiveTab(tab.id); setFeedback(''); }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="builder-code-heading">
              <span>{selectedTab.id === 'server' ? 'src/server.ts' : selectedTab.id === 'environment' ? '.env.example' : selectedTab.id === 'tenant' ? 'tenant-route.ts' : selectedTab.id === 'install' ? 'Install commands' : 'SETUP.md'}</span>
              <button type="button" onClick={() => void copyCurrentSection()}>Copy section</button>
            </div>
            <pre className="builder-code" role="tabpanel"><code>{selectedTab.content}</code></pre>
            <div className="builder-output-actions">
              <button className="builder-download" type="button" onClick={downloadGuide}>Download setup guide <span aria-hidden="true">↓</span></button>
              <a className="builder-demo-link" href="/demo">Open working auth demo <span aria-hidden="true">↗</span></a>
            </div>
            {feedback && <p className="builder-feedback" role="status">{feedback}</p>}
            <p className="builder-notice">No credentials are sent from this page. Add real secrets only in your own environment.</p>
          </section>
        </section>

        <section className="builder-next-steps" aria-label="How the setup works">
          <div><span>01</span><strong>Choose</strong><p>Select the options your app needs.</p></div>
          <div><span>02</span><strong>Download</strong><p>Get a generated guide and starter server code.</p></div>
          <div><span>03</span><strong>Integrate</strong><p>Adapt, test, and deploy it in your own stack.</p></div>
        </section>
      </main>

      <footer className="builder-footer">
        <span>Universal Auth</span>
        <span>A reusable authentication foundation, not a security certification.</span>
        <a href="/demo">Explore the working demo</a>
      </footer>
    </div>
  );
}

export default SetupBuilder;
