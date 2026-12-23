import { IANAZone } from 'luxon';

export interface Config {
  databaseUrl: string;
  jwtSecret: string;
  corsOrigins: string[];
  clinicTimeZone: string;
  port: number;
  logLevel: string;
  loginAttemptsPerMinute: number;
  /** Proxies in front of the API whose X-Forwarded-For entry is trusted (0 = none). */
  trustProxyHops: number;
}

const DEFAULT_CORS_ORIGINS = 'http://localhost:5173,http://localhost:4173,http://localhost:5174';

/**
 * Reads and validates configuration from the environment. Locally the values come from
 * apps/api/.env (loaded by Node's --env-file-if-exists; see .env.example); in CI and on the
 * host they are real environment variables. Credentials have no fallback in code: a missing
 * DATABASE_URL or JWT_SECRET stops startup instead of running with a guessed value.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const missing = ['DATABASE_URL', 'JWT_SECRET'].filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Locally, run `npm run setup` (it creates apps/api/.env from .env.example).',
    );
  }

  const clinicTimeZone = env.CLINIC_TIMEZONE ?? 'America/New_York';
  if (!IANAZone.isValidZone(clinicTimeZone)) {
    throw new Error(`CLINIC_TIMEZONE is not a valid IANA time zone: ${clinicTimeZone}`);
  }

  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`PORT must be a positive integer, got: ${env.PORT}`);
  }

  const loginAttemptsPerMinute = Number(env.LOGIN_ATTEMPTS_PER_MINUTE ?? 10);
  if (!Number.isInteger(loginAttemptsPerMinute) || loginAttemptsPerMinute <= 0) {
    throw new Error(
      `LOGIN_ATTEMPTS_PER_MINUTE must be a positive integer, got: ${env.LOGIN_ATTEMPTS_PER_MINUTE}`,
    );
  }

  // Only the entries added by the host's own proxies can be trusted; anything further left in
  // X-Forwarded-For was written by the client and could be made up to dodge the rate limit.
  const trustProxyHops = Number(env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error(
      `TRUST_PROXY_HOPS must be a whole number (0 or more), got: ${env.TRUST_PROXY_HOPS}`,
    );
  }

  return {
    databaseUrl: env.DATABASE_URL as string,
    jwtSecret: env.JWT_SECRET as string,
    corsOrigins: (env.CORS_ORIGINS ?? DEFAULT_CORS_ORIGINS)
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    clinicTimeZone,
    port,
    logLevel: env.LOG_LEVEL ?? 'info',
    loginAttemptsPerMinute,
    trustProxyHops,
  };
}
