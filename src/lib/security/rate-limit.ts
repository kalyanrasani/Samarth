import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';

interface WindowEntry {
  timestamps: number[];
}

const globalRateStore = globalThis as unknown as {
  __samarthRateStore?: Map<string, WindowEntry>;
};

function getStore(): Map<string, WindowEntry> {
  if (!globalRateStore.__samarthRateStore) {
    globalRateStore.__samarthRateStore = new Map();
  }
  return globalRateStore.__samarthRateStore;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAfterMs: number;
}

export function checkSlidingRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const store = getStore();
  const entry = store.get(bucketKey) || { timestamps: [] };

  const active = entry.timestamps.filter((ts) => now - ts < windowMs);
  if (active.length >= maxRequests) {
    const oldest = active[0] ?? now;
    store.set(bucketKey, { timestamps: active });
    return {
      allowed: false,
      remaining: 0,
      resetAfterMs: Math.max(1000, windowMs - (now - oldest)),
    };
  }

  active.push(now);
  store.set(bucketKey, { timestamps: active });
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    resetAfterMs: windowMs,
  };
}

/**
 * Cross-instance hourly rate limit check backed by Supabase `ai_usage_logs`.
 * Fails safe if database check succeeds; falls back cleanly to in-memory limiter if queried rapidly.
 */
export async function enforceAiQuota(
  supabase: SupabaseClient,
  userId: string,
  action: string
): Promise<RateLimitResult> {
  const memResult = checkSlidingRateLimit(`ai:${userId}`, 25, 10 * 60 * 1000);
  if (!memResult.allowed) {
    return memResult;
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count, error } = await supabase
    .from('ai_usage_logs')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', oneHourAgo);

  if (!error && typeof count === 'number' && count >= 60) {
    return {
      allowed: false,
      remaining: 0,
      resetAfterMs: 15 * 60 * 1000,
    };
  }

  void action;
  return memResult;
}
