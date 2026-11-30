import { NextResponse } from 'next/server';
import { getSystemHealthSummary } from '@/lib/security/env';

/**
 * Compatibility config endpoint returning ONLY non-sensitive readiness flags.
 * Never reveals key values, key masks, model names, or provider identifiers.
 */
export async function GET() {
  const health = await getSystemHealthSummary();
  return NextResponse.json({
    configured: health.aiConfigured,
    supabaseConfigured: health.supabaseConfigured,
    encryptionConfigured: health.encryptionConfigured,
  });
}
