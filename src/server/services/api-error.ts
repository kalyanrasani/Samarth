import 'server-only';
import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AuthRequiredError } from '@/lib/security/authorization';
import { logServerError } from '@/lib/monitoring/logger';

export function handleApiError(scope: string, err: unknown): NextResponse {
  if (err instanceof AuthRequiredError) {
    return NextResponse.json(
      { success: false, error: err.code, message: err.message },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    const first = err.issues[0];
    return NextResponse.json(
      {
        success: false,
        error: 'VALIDATION_ERROR',
        message: first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Invalid request payload.',
      },
      { status: 400 }
    );
  }

  const msg = err instanceof Error ? err.message : 'Unexpected server error.';
  logServerError(scope, err);

  if (msg.startsWith('MISSING_API_KEY') || msg.startsWith('INVALID_API_KEY')) {
    return NextResponse.json({ success: false, error: 'SERVICE_UNAVAILABLE', message: 'Automated enhancement is temporarily unavailable; please retry or enter details manually.' }, { status: 503 });
  }
  if (/Missing application encryption KEK|SAMARTH_MASTER_KEK|Unknown or retired KEK/i.test(msg)) {
    return NextResponse.json(
      { success: false, error: 'ENCRYPTION_SETUP_REQUIRED', message: 'Workspace encryption key configuration is missing on this server.' },
      { status: 503 }
    );
  }
  if (/Failed reading Master Resume|Failed saving Master Resume|Key store read failed|Profile update failed/i.test(msg)) {
    return NextResponse.json(
      { success: false, error: 'STORAGE_UNAVAILABLE', message: 'Workspace database storage could not be reached cleanly.' },
      { status: 503 }
    );
  }
  if (msg.startsWith('RATE_LIMITED')) {
    return NextResponse.json({ success: false, error: 'RATE_LIMITED', message: msg }, { status: 429 });
  }
  if (/signature validation|exceeds \d+ MB|empty|Could not read text|No readable text|invalid PDF|invalid DOCX/i.test(msg)) {
    return NextResponse.json({ success: false, error: 'INVALID_FILE', message: msg }, { status: 400 });
  }

  return NextResponse.json(
    { success: false, error: 'SERVER_ERROR', message: 'Request could not be completed safely.' },
    { status: 500 }
  );
}
