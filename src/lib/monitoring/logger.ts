import 'server-only';

/**
 * Redacts potential secrets, tokens, emails, and keys from error logs.
 */
export function redactLogText(input: string): string {
  return input
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{16,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+[0-9A-Za-z\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]');
}

export function logServerError(scope: string, err: unknown): void {
  const raw = err instanceof Error ? err.message : String(err);
  console.error(`[samarth:${scope}]`, redactLogText(raw));

  // Optional Sentry forwarding hook when NEXT_PUBLIC_SENTRY_DSN is configured
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
  if (dsn) {
    // Non-blocking lightweight hook placeholder for Sentry SDK when installed/configured
  }
}
