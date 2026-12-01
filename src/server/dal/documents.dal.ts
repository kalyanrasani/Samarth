import 'server-only';
import type { AuthenticatedContext } from '@/lib/security/authorization';

export interface UploadedDocumentRecord {
  id: string;
  fileName: string;
  mimeType: string;
  byteSize: number;
  storagePath: string;
  viewUrl: string;
  createdAt: string;
}

export async function listUserUploadedDocuments(
  ctx: AuthenticatedContext
): Promise<UploadedDocumentRecord[]> {
  const [{ data: docs, error }, { data: audits }] = await Promise.all([
    ctx.supabase
      .from('document_assets')
      .select('id, storage_path, mime_type, byte_size, created_at')
      .eq('user_id', ctx.userId)
      .eq('bucket_id', 'samarth-documents')
      .is('soft_deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(10),
    ctx.supabase
      .from('audit_logs')
      .select('resource_id, metadata')
      .eq('user_id', ctx.userId)
      .eq('action', 'upload_document')
      .order('created_at', { ascending: false })
      .limit(20),
  ]);

  if (error || !docs || docs.length === 0) {
    return [];
  }

  const nameMap = new Map<string, string>();
  for (const row of audits || []) {
    const rid = row.resource_id ? String(row.resource_id) : '';
    const meta = (row.metadata as Record<string, unknown> | null) || null;
    if (rid && meta && typeof meta.fileName === 'string' && meta.fileName.trim()) {
      nameMap.set(rid, meta.fileName.trim());
    }
  }

  const results = await Promise.all(
    docs.map(async (doc) => {
      const storagePath = String(doc.storage_path);
      const ext =
        doc.mime_type === 'application/pdf'
          ? 'pdf'
          : 'docx';
      const fallbackName = `Uploaded_Resume.${ext}`;
      const fileName = nameMap.get(String(doc.id)) || fallbackName;
      const { data: signed } = await ctx.supabase.storage
        .from('samarth-documents')
        .createSignedUrl(storagePath, 3600);

      return {
        id: String(doc.id),
        fileName,
        mimeType: String(doc.mime_type),
        byteSize: Number(doc.byte_size || 0),
        storagePath,
        viewUrl: signed?.signedUrl || '',
        createdAt: String(doc.created_at),
      };
    })
  );

  return results;
}
