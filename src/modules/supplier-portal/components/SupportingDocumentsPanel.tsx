import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { FileText, FileUp, Image, Paperclip, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { SupportingDocument } from '../../../shared/types';
import { OTHER_DOCUMENT, documentLabel, documentTypes, type MeasureCatalogue } from '../../../shared/measures';
import { getRecords, removeRecord, upsertRecord } from '../../../shared/services/records';
import { getDocumentFile, removeDocumentFile, saveDocumentFile } from '../services/local-document.service';

interface PreviewRecord { document: SupportingDocument; url?: string; }

interface PanelProps { reportId: string; locked?: boolean; /** The template the report is filled in under: it decides which kinds of document can be chosen. */ catalogue: MeasureCatalogue; /** Called after a document is added or removed, so the screen can refresh its checklist. */ onChange?: () => void; }

export function SupportingDocumentsPanel({ reportId, locked = false, catalogue, onChange }: PanelProps) {
  const { t, i18n } = useTranslation('supplier');
  const kinds = [...documentTypes(catalogue).map((item) => item.id), OTHER_DOCUMENT];
  const labelFor = (id: string) => documentLabel(id, catalogue, i18n.language, t as never);
  const [category, setCategory] = useState(kinds[0] ?? OTHER_DOCUMENT);
  const [items, setItems] = useState<PreviewRecord[]>([]);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const [isOnline, setIsOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const objectUrls = useRef(new Set<string>());

  const loadItems = useCallback(async () => {
    const documents = getRecords('supportingDocuments').filter((document) => document.reportId === reportId).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.current.clear();
    const previews = await Promise.all(documents.map(async (document) => {
      try {
        const stored = await getDocumentFile(document.id);
        if (stored && (document.mimeType.startsWith('image/') || document.mimeType === 'application/pdf')) {
          const url = URL.createObjectURL(stored.file);
          objectUrls.current.add(url);
          return { document, url };
        }
        return { document };
      } catch { return { document }; }
    }));
    setItems(previews);
  }, [reportId]);

  useEffect(() => { void loadItems(); return () => { objectUrls.current.forEach((url) => URL.revokeObjectURL(url)); objectUrls.current.clear(); }; }, [loadItems]);
  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => { window.removeEventListener('online', online); window.removeEventListener('offline', offline); };
  }, []);

  const addFiles = async (files: FileList | File[]) => {
    setError('');
    for (const file of Array.from(files)) {
      if (file.size > 10 * 1024 * 1024) { setError(t('documentTooLarge')); continue; }
      const id = `doc-${reportId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const document: SupportingDocument = { id, reportId, category, fileName: file.name, mimeType: file.type || 'application/octet-stream', sizeBytes: file.size, addedAt: new Date().toISOString() };
      try {
        await saveDocumentFile(id, reportId, file);
        if (!upsertRecord('supportingDocuments', document)) { await removeDocumentFile(id); setError(t('documentStorageUnavailable')); continue; }
        await loadItems();
        onChange?.();
      } catch { setError(t('documentStorageUnavailable')); }
    }
  };

  const remove = async (document: SupportingDocument) => {
    removeRecord('supportingDocuments', document.id);
    try { await removeDocumentFile(document.id); } catch { /* Metadata is still removed from this demo report. */ }
    onChange?.();
    setItems((current) => { const removed = current.find((item) => item.document.id === document.id); if (removed?.url) { URL.revokeObjectURL(removed.url); objectUrls.current.delete(removed.url); } return current.filter((item) => item.document.id !== document.id); });
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => { event.preventDefault(); setDragging(false); if (!locked && isOnline && event.dataTransfer.files.length) void addFiles(event.dataTransfer.files); };

  return <section className="document-section"><div className="document-section-heading"><div><h3>{t('supportingDocuments')}</h3><p>{t('documentsHint')}</p></div><span><Paperclip size={15} />{items.length}</span></div>
    {!locked && <><label className={`document-dropzone${dragging ? ' dragging' : ''}${isOnline ? '' : ' disabled'}`} onDragOver={(event) => { event.preventDefault(); if (isOnline) setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={onDrop}><input type="file" multiple disabled={!isOnline} onChange={(event) => { if (isOnline && event.target.files) void addFiles(event.target.files); event.currentTarget.value = ''; }} /><span className="document-upload-icon"><FileUp size={18} /></span><strong>{t(isOnline ? 'dropFiles' : 'offlineDocumentUpload')}</strong><small>{t('documentsLimit')}</small>{isOnline && <span className="document-select-button">{t('chooseFiles')}</span>}</label><label className="document-category"><span>{t('documentCategory')}</span><select value={category} onChange={(event) => setCategory(event.target.value)}>{kinds.map((id) => <option key={id} value={id}>{labelFor(id)}</option>)}</select></label></>}
    {error && <p className="document-error" role="alert">{error}</p>}
    {items.length ? <ul className="document-list">{items.map(({ document, url }) => <li key={document.id}><span className="document-type-icon">{document.mimeType.startsWith('image/') ? <Image size={17} /> : <FileText size={17} />}</span><span className="document-meta"><strong>{document.fileName}</strong><small>{labelFor(document.category)} · {(document.sizeBytes / 1024).toFixed(0)} KB · {new Date(document.addedAt).toLocaleDateString()}</small></span><span className="document-actions">{url && <a href={url} target="_blank" rel="noreferrer">{t('preview')}</a>}{!locked && <button type="button" aria-label={t('removeDocument', { name: document.fileName })} onClick={() => void remove(document)}><Trash2 size={15} /></button>}</span></li>)}</ul> : <p className="document-empty">{t('noDocuments')}</p>}
  </section>;
}
