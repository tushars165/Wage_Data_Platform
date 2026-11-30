import { MAX_DOCUMENT_BYTES } from '../../../src/shared/api/contract';
import { accessContext, checkWrite, visibleRecords } from '../access';
import type { Database } from '../db/client';
import { ApiError } from '../errors';
import type { Route } from '../http';
import { requireUser } from '../sessions';
import type { FileStorage } from '../storage';

/** Types a browser can show safely inline. Everything else is downloaded as an attachment. */
const INLINE = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/gif', 'image/webp']);

/**
 * Supporting-document files. The record (`supporting-documents/{id}`) is saved first; its file follows.
 * Upload: only the supplier, for a report in scope that is not submitted; the Content-Type and size must match the
 * record. Download: anyone who can see the record.
 */
export function documentRoutes(db: Database, files: FileStorage): Route[] {
  return [
    {
      method: 'PUT', path: '/supporting-documents/:id/file',
      async handler(request) {
        // Read (and size-check) the body first, so an oversized upload is refused before any other work.
        const body = await request.bytes(MAX_DOCUMENT_BYTES);
        const ctx = await accessContext(db, await requireUser(db, request));
        const record = visibleRecords(ctx, 'supportingDocuments').find((item) => item.id === request.params.id);
        if (!record) throw new ApiError('not-found', 'Save the document record before uploading its file.', { status: 404 });
        checkWrite(ctx, 'supportingDocuments', record, record);
        if (body.length === 0) throw new ApiError('validation', 'The file is empty.', { status: 400 });
        const type = (request.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (type !== record.mimeType.toLowerCase()) throw new ApiError('validation', `The file type (${type || 'none'}) does not match the document record (${record.mimeType}).`, { status: 400 });
        if (body.length !== record.sizeBytes) throw new ApiError('validation', 'The file size does not match the document record.', { status: 400 });
        await files.put(`document:${record.id}`, body);
      },
    },
    {
      method: 'GET', path: '/supporting-documents/:id/file',
      async handler(request, reply) {
        const ctx = await accessContext(db, await requireUser(db, request));
        const record = visibleRecords(ctx, 'supportingDocuments').find((item) => item.id === request.params.id);
        const file = record ? await files.get(`document:${record.id}`) : null;
        if (!record || !file) throw new ApiError('not-found', 'There is no file for this document.', { status: 404 });
        const disposition = INLINE.has(record.mimeType) ? 'inline' : 'attachment';
        reply.headers.set('Content-Type', record.mimeType || 'application/octet-stream');
        reply.headers.set('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(record.fileName)}`);
        reply.headers.set('Content-Security-Policy', "default-src 'none'; sandbox");
        reply.headers.set('Cache-Control', 'private, no-store');
        return file.data;
      },
    },
  ];
}
