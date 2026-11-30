import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

export type AuditMetadata = Record<string, string | number | boolean>;

/**
 * Writes an append-only audit log entry without recording sensitive PII or document content.
 */
export async function recordAuditEvent(
  supabase: SupabaseClient,
  userId: string,
  action: string,
  resourceType: string,
  resourceId?: string,
  metadata: AuditMetadata = {}
): Promise<void> {
  try {
    await supabase.from('audit_logs').insert({
      user_id: userId,
      action,
      resource_type: resourceType,
      resource_id: resourceId || null,
      metadata,
    });
  } catch (err) {
    // Audit write error should be logged safely without exposing sensitive fields
    console.error('[audit] failed writing event:', action, err instanceof Error ? err.message : 'unknown');
  }
}

export async function recordAiUsage(
  supabase: SupabaseClient,
  userId: string,
  action: string,
  status: 'ok' | 'rejected' | 'rate_limited' | 'error',
  latencyMs: number
): Promise<void> {
  try {
    await supabase.from('ai_usage_logs').insert({
      user_id: userId,
      action,
      status,
      latency_ms: Math.max(0, Math.round(latencyMs)),
    });
  } catch {
    // Non-fatal telemetry failure
  }
}
