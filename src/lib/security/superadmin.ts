import 'server-only';

export function getSuperAdminEmails(): string[] {
  const raw = (process.env.SAMARTH_SUPERADMIN_EMAILS || process.env.SAMARTH_SUPERADMIN_EMAIL || '').trim();
  if (!raw) return [];
  return raw
    .split(/[\s,;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const allowlist = getSuperAdminEmails();
  if (allowlist.length === 0) return false;
  return allowlist.includes(email.trim().toLowerCase());
}
