import { getApiClient } from '../api/client';

/** A supporting document's file, from the server. Undefined when there is none or it cannot be loaded. */
export async function readDocumentFile(id: string): Promise<Blob | undefined> {
  return getApiClient().downloadDocumentFile(id).catch(() => undefined);
}
