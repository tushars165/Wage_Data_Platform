import { getApiClient } from '../../../shared/api/client';
import { enqueueRemoteTask } from '../../../shared/services/remote-records';

interface StoredDocument { id: string; reportId: string; file: Blob; }

/**
 * Uploads a supporting document's file. The upload is queued on the next tick, after the caller has queued the
 * document's record (`upsertRecord`): the server only accepts a file for a record that exists.
 */
export async function saveDocumentFile(id: string, _reportId: string, file: Blob): Promise<void> {
  setTimeout(() => enqueueRemoteTask(() => getApiClient().uploadDocumentFile(id, file)), 0);
}

/** The file from the server. */
export async function getDocumentFile(id: string): Promise<StoredDocument | undefined> {
  const file = await getApiClient().downloadDocumentFile(id).catch(() => undefined);
  return file ? { id, reportId: '', file } : undefined;
}

/** Nothing to do: the server deletes the file together with the document record. */
export const removeDocumentFile = async (_id: string): Promise<void> => undefined;
