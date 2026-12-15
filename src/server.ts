import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import helmet from 'helmet';
import { ConsoleEmailProvider } from './adapters/console-email.provider.js';
import { InMemoryAdapter } from './adapters/memory.adapter.js';
import { GitHubOAuthStrategy } from './adapters/oauth/github.strategy.js';
import { GoogleOAuthStrategy } from './adapters/oauth/google.strategy.js';
import { PrismaAdapter } from './adapters/prisma.adapter.js';
import { PrismaRateLimitStore } from './adapters/prisma-rate-limit.store.js';
import { ResendEmailProvider } from './adapters/resend-email.provider.js';
import type { StorageAdapter } from './core/adapter.interface.js';
import { CryptoEngine } from './core/crypto.js';
import { AuthService } from './core/auth.service.js';
import { EmailProvider } from './core/email.interface.js';
import { OAuthStrategy } from './core/oauth.interface.js';
import { OAuthService } from './core/oauth.service.js';
import { createAuthRouter, createAuthGuard, authErrorHandler } from './transport/express.routes.js';
import { createOAuthRouter } from './transport/oauth.middleware.js';

interface AuthenticatedRequest extends Request {
  user?: { userId: string; email: string };
}

function createEmailProvider(): EmailProvider {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('RESEND_API_KEY is required in production.');
    }
    return new ConsoleEmailProvider();
  }

  const from = process.env.RESEND_FROM_EMAIL;
  if (!from) {
    throw new Error('RESEND_FROM_EMAIL is required when RESEND_API_KEY is set.');
  }
  return new ResendEmailProvider(apiKey, from);
}

function createOAuthStrategies(): OAuthStrategy[] {
  const strategies: OAuthStrategy[] = [];
  const googleClientId = process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (googleClientId || googleClientSecret) {
    if (!googleClientId || !googleClientSecret || !process.env.GOOGLE_REDIRECT_URI) {
      throw new Error('GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI are required together.');
    }
    strategies.push(new GoogleOAuthStrategy({
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      redirectUri: process.env.GOOGLE_REDIRECT_URI,
    }));
  }

  const githubClientId = process.env.GITHUB_CLIENT_ID;
  const githubClientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (githubClientId || githubClientSecret) {
    if (!githubClientId || !githubClientSecret || !process.env.GITHUB_REDIRECT_URI) {
      throw new Error('GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and GITHUB_REDIRECT_URI are required together.');
    }
    strategies.push(new GitHubOAuthStrategy({
      clientId: githubClientId,
      clientSecret: githubClientSecret,
      redirectUri: process.env.GITHUB_REDIRECT_URI,
    }));
  }

  return strategies;
}

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function refreshTokenTtlDays(value: string): number {
  const match = /^(\d+)(m|h|d)$/.exec(value);
  if (!match) throw new Error('REFRESH_TOKEN_TTL must be an integer followed by m, h, or d.');
  const amount = Number(match[1]);
  if (amount < 1) throw new Error('REFRESH_TOKEN_TTL must be positive.');
  return match[2] === 'd' ? amount : match[2] === 'h' ? amount / 24 : amount / 1440;
}

const isProduction = process.env.NODE_ENV === 'production';
const jwtSecret = process.env.JWT_ACCESS_SECRET?.trim();
if (!jwtSecret) {
  throw new Error('JWT_ACCESS_SECRET is required.');
}
if (Buffer.byteLength(jwtSecret, 'utf8') < 32) {
  throw new Error('JWT_ACCESS_SECRET must be at least 32 bytes.');
}
if (isProduction && !process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is required in production.');
}

const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: isProduction ? undefined : false }));
app.use(express.json({ limit: '16kb' }));
app.use(cookieParser());
if (process.env.TRUST_PROXY_HOPS) {
  const trustedProxyHops = Number(process.env.TRUST_PROXY_HOPS);
  if (!Number.isInteger(trustedProxyHops) || trustedProxyHops < 1) {
    throw new Error('TRUST_PROXY_HOPS must be a positive integer.');
  }
  app.set('trust proxy', trustedProxyHops);
}

const prismaClient = isProduction ? new PrismaClient() : undefined;
const storageAdapter: StorageAdapter = prismaClient
  ? new PrismaAdapter(prismaClient)
  : new InMemoryAdapter();
const cryptoEngine = new CryptoEngine(jwtSecret);
const emailProvider = createEmailProvider();
const authConfig = {
  jwtSecret,
  accessTokenExpiry: process.env.ACCESS_TOKEN_TTL ?? '15m',
  refreshTokenExpiryDays: refreshTokenTtlDays(process.env.REFRESH_TOKEN_TTL ?? '7d'),
  emailVerificationRequired: process.env.EMAIL_VERIFICATION_REQUIRED
    ? process.env.EMAIL_VERIFICATION_REQUIRED === 'true'
    : isProduction,
};
const authService = new AuthService(storageAdapter, cryptoEngine, authConfig, emailProvider);
const oauthService = new OAuthService(storageAdapter, cryptoEngine, authConfig, createOAuthStrategies());
const rateLimitStore = prismaClient ? new PrismaRateLimitStore(prismaClient) : undefined;

app.use('/api/auth', createAuthRouter({
  authService,
  crypto: cryptoEngine,
  isProduction,
  rateLimitStore,
}));
app.use('/api/auth', createOAuthRouter({
  oauthService,
  isProduction,
  cookieDomain: process.env.COOKIE_DOMAIN,
}));

const authGuard = createAuthGuard(cryptoEngine);
app.get('/api/health', (_req, res) => {
  if (!prismaClient) {
    res.json({ success: true, status: 'ok' });
    return;
  }
  void prismaClient.$queryRaw`SELECT 1`
    .then(() => res.json({ success: true, status: 'ok' }))
    .catch((error: unknown) => {
      console.error('Health check could not reach the database:', error);
      res.status(503).json({ success: false, status: 'unavailable' });
    });
});
app.get('/api/protected/profile', authGuard, (req, res) => {
  res.json({
    success: true,
    message: 'Welcome to the protected dashboard!',
    user: (req as AuthenticatedRequest).user,
  });
});

app.use(authErrorHandler);
app.use('/api', (_req, res) => {
  res.status(404).json({ success: false, code: 'NOT_FOUND', message: 'API route not found.' });
});

const frontendDirectory = resolve(process.cwd(), 'web', 'dist');
if (existsSync(frontendDirectory)) {
  app.use(express.static(frontendDirectory, {
    index: false,
    maxAge: isProduction ? '1y' : 0,
    immutable: isProduction,
  }));
  app.get('*', (req, res, next) => {
    if (req.path === '/api' || req.path.startsWith('/api/')) {
      next();
      return;
    }
    if (extname(req.path) || !req.accepts('html')) {
      next();
      return;
    }
    res.sendFile(resolve(frontendDirectory, 'index.html'), (error) => {
      if (error) next(error);
    });
  });
}

app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled server error:', error);
  if (res.headersSent) {
    next(error);
    return;
  }
  res.status(500).json({
    success: false,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'Internal server error.',
  });
});

const port = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
const server = app.listen(port, () => {
  console.log(`Auth plugin server running on port ${port}`);
  if (!isProduction) console.log('Using in-memory storage for local development.');
});
const rateLimitCleanupTimer = rateLimitStore
  ? setInterval(() => {
      void rateLimitStore.cleanupExpired().catch((error: unknown) => {
        console.error('Failed to clean expired rate-limit buckets:', error);
      });
    }, 5 * 60 * 1000)
  : undefined;
rateLimitCleanupTimer?.unref?.();

function shutdown(signal: string): void {
  console.info(`Received ${signal}; shutting down.`);
  if (rateLimitCleanupTimer) clearInterval(rateLimitCleanupTimer);
  server.close((error) => {
    if (error) {
      console.error('Failed to close HTTP server cleanly:', error);
      process.exitCode = 1;
    }
    if (prismaClient) {
      void prismaClient.$disconnect().catch((disconnectError: unknown) => {
        console.error('Failed to disconnect Prisma cleanly:', disconnectError);
        process.exitCode = 1;
      });
    }
  });
}

process.once('SIGINT', () => shutdown('SIGINT'));
process.once('SIGTERM', () => shutdown('SIGTERM'));
