import { NextResponse } from 'next/server';
import { getSystemHealthSummary } from '@/lib/security/env';

/**
 * Reports non-sensitive readiness flags for Samarth deployment verification.
 * Never exposes API keys, KEK values, database secrets, or underlying AI model/provider names.
 */
export async function GET() {
  const health = await getSystemHealthSummary();
  return NextResponse.json({
    ok: true,
    ...health,
  });
}
