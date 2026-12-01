import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuthenticatedContext } from '@/lib/security/authorization';
import { recordAuditEvent } from '@/lib/security/audit';
import { listUserUploadedDocuments } from '@/server/dal/documents.dal';
import {
  computeSha256,
  detectSafeImageMime,
  MAX_AVATAR_BYTES,
  MAX_DOCUMENT_BYTES,
  validateDocumentUploadBuffer,
} from '@/lib/security/file-validation';
import { handleApiError } from '@/server/services/api-error';

const AvatarUploadSchema = z.object({
  kind: z.literal('avatar'),
  base64Data: z.string().min(16).max(4_000_000),
});

const DocumentUploadSchema = z.object({
  kind: z.literal('document'),
  fileName: z.string().trim().max(260).optional(),
  mimeType: z.enum([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ]),
  base64Data: z.string().min(16).max(12_000_000),
  isClientEncrypted: z.boolean().default(false),
  deleteAfterParse: z.boolean().default(false),
});

const UploadRequestSchema = z.discriminatedUnion('kind', [
  AvatarUploadSchema,
  DocumentUploadSchema,
]);

const DeleteAssetSchema = z.object({
  bucket: z.enum(['samarth-avatars', 'samarth-documents']),
  assetPath: z.string().trim().min(3).max(300),
});

function extFromSafeImageMime(mime: 'image/png' | 'image/jpeg' | 'image/webp'): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export async function GET() {
  try {
    const ctx = await requireAuthenticatedContext();
    const documents = await listUserUploadedDocuments(ctx);
    return NextResponse.json({ success: true, data: { documents } });
  } catch (err) {
    return handleApiError('api:documents:get', err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const body = UploadRequestSchema.parse(await req.json());

    if (body.kind === 'avatar') {
      const cleanedBase64 = body.base64Data.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
      const buf = Buffer.from(cleanedBase64, 'base64');
      if (buf.length === 0 || buf.length > MAX_AVATAR_BYTES) {
        return NextResponse.json(
          { success: false, error: 'INVALID_FILE', message: 'Profile photo must be between 1 byte and 2 MB.' },
          { status: 400 }
        );
      }

      const safeMime = detectSafeImageMime(buf);
      if (!safeMime) {
        return NextResponse.json(
          {
            success: false,
            error: 'INVALID_FILE',
            message: 'Unsupported image signature. Only PNG, JPEG, and WebP photos are allowed.',
          },
          { status: 400 }
        );
      }

      const ext = extFromSafeImageMime(safeMime);
      const assetPath = `${ctx.userId}/avatar-${Date.now()}.${ext}`;

      const { error: uploadErr } = await ctx.supabase.storage
        .from('samarth-avatars')
        .upload(assetPath, buf, { contentType: safeMime, upsert: false });

      if (uploadErr) {
        throw new Error(`Avatar upload failed: ${uploadErr.message}`);
      }

      const { data: signed } = await ctx.supabase.storage
        .from('samarth-avatars')
        .createSignedUrl(assetPath, 3600);

      await recordAuditEvent(ctx.supabase, ctx.userId, 'upload_avatar', 'storage', assetPath, {
        mimeType: safeMime,
        byteSize: buf.length,
      });

      return NextResponse.json({
        success: true,
        data: {
          assetPath,
          signedUrl: signed?.signedUrl || '',
          mimeType: safeMime,
        },
      });
    }

    const buf = body.isClientEncrypted
      ? Buffer.from(body.base64Data, 'base64')
      : validateDocumentUploadBuffer(body.base64Data, body.mimeType);

    if (buf.length === 0 || buf.length > MAX_DOCUMENT_BYTES) {
      return NextResponse.json(
        { success: false, error: 'INVALID_FILE', message: 'Document exceeds 8 MB size limit.' },
        { status: 400 }
      );
    }

    const sha256 = computeSha256(buf);
    const assetId = crypto.randomUUID();
    const assetPath = `${ctx.userId}/${assetId}.${body.mimeType === 'application/pdf' ? 'pdf' : 'docx'}`;

    const { error: docUploadErr } = await ctx.supabase.storage
      .from('samarth-documents')
      .upload(assetPath, buf, {
        contentType: body.isClientEncrypted ? 'application/octet-stream' : body.mimeType,
        upsert: false,
      });

    if (docUploadErr) {
      throw new Error(`Document upload failed: ${docUploadErr.message}`);
    }

    const { error: metaErr } = await ctx.supabase.from('document_assets').insert({
      id: assetId,
      user_id: ctx.userId,
      bucket_id: 'samarth-documents',
      storage_path: assetPath,
      sha256,
      mime_type: body.mimeType,
      byte_size: buf.length,
      is_client_encrypted: body.isClientEncrypted,
      delete_after_parse: body.deleteAfterParse,
    });

    if (metaErr) {
      await ctx.supabase.storage.from('samarth-documents').remove([assetPath]);
      throw new Error(`Document metadata registration failed: ${metaErr.message}`);
    }

    const safeFileName =
      body.fileName?.trim() ||
      `Uploaded_Resume.${body.mimeType === 'application/pdf' ? 'pdf' : 'docx'}`;

    await recordAuditEvent(ctx.supabase, ctx.userId, 'upload_document', 'document_asset', assetId, {
      fileName: safeFileName,
      mimeType: body.mimeType,
      isClientEncrypted: body.isClientEncrypted,
    });

    const { data: signedDoc } = await ctx.supabase.storage
      .from('samarth-documents')
      .createSignedUrl(assetPath, 3600);

    return NextResponse.json({
      success: true,
      data: {
        id: assetId,
        assetId,
        assetPath,
        storagePath: assetPath,
        fileName: safeFileName,
        mimeType: body.mimeType,
        byteSize: buf.length,
        viewUrl: signedDoc?.signedUrl || '',
        createdAt: new Date().toISOString(),
        sha256,
      },
    });
  } catch (err) {
    return handleApiError('api:documents:post', err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const ctx = await requireAuthenticatedContext();
    const body = DeleteAssetSchema.parse(await req.json());

    // Strict ownership boundary check beyond RLS
    if (!body.assetPath.startsWith(`${ctx.userId}/`)) {
      return NextResponse.json(
        { success: false, error: 'FORBIDDEN', message: 'Cannot delete asset outside your workspace.' },
        { status: 403 }
      );
    }

    await ctx.supabase.storage.from(body.bucket).remove([body.assetPath]);
    if (body.bucket === 'samarth-documents') {
      await ctx.supabase
        .from('document_assets')
        .update({ soft_deleted_at: new Date().toISOString() })
        .eq('user_id', ctx.userId)
        .eq('storage_path', body.assetPath);
    }

    await recordAuditEvent(ctx.supabase, ctx.userId, 'delete_asset', 'storage', body.assetPath);
    return NextResponse.json({ success: true });
  } catch (err) {
    return handleApiError('api:documents:delete', err);
  }
}
