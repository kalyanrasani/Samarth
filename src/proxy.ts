import type { NextRequest } from 'next/server';
import { refreshSupabaseProxySession } from '@/lib/supabase/middleware';

export async function proxy(request: NextRequest) {
  return refreshSupabaseProxySession(request);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
