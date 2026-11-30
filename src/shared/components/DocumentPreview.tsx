import { Download, File, FileImage, FileText, Maximize2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { SupportingDocument } from '../types';
import { readDocumentFile } from '../services/document-files';
import { Skeleton } from './Loaders';

export interface DocumentPreviewLabels { open: string; download: string; unavailable: string; sampleRecord: string; close: string; }
type Kind = 'image' | 'pdf' | 'other';
const kindOf = (mime: string): Kind => (mime.startsWith('image/') ? 'image' : mime === 'application/pdf' ? 'pdf' : 'other');
const KindIcon = { image: FileImage, pdf: FileText, other: File } as const;

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Loads a stored file as an object URL, or reports that only a sample record exists. */
function useDocumentUrl(documentId: string) {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'missing'; url?: string }>({ status: 'loading' });
  useEffect(() => {
    let active = true; let objectUrl: string | undefined;
    void readDocumentFile(documentId).then((file) => {
      if (!active) return;
      if (!file) { setState({ status: 'missing' }); return; }
      objectUrl = URL.createObjectURL(file);
      setState({ status: 'ready', url: objectUrl });
    });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [documentId]);
  return state;
}

export function DocumentLightbox({ url, kind, name, onClose, closeLabel }: { url: string; kind: Kind; name: string; onClose: () => void; closeLabel: string }) {
  useEffect(() => {
    const esc = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('keydown', esc); document.body.style.overflow = overflow; };
  }, [onClose]);
  return <div className="doc-lightbox" role="dialog" aria-modal="true" aria-label={name} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <header><strong>{name}</strong><button type="button" className="admin-icon-button" onClick={onClose} aria-label={closeLabel}><X size={18} /></button></header>
    <div className="doc-lightbox-stage">{kind === 'image' ? <img src={url} alt={name} /> : <iframe src={url} title={name} />}</div>
  </div>;
}

/** Preview tile for a supporting document: thumbnail (image / first PDF page), details, open and download. */
export function DocumentPreviewTile({ document: doc, labels, dateLabel, categoryLabel }: { document: SupportingDocument; labels: DocumentPreviewLabels; dateLabel?: string; /** The kind of document in the user's language. Falls back to the stored category. */ categoryLabel?: string }) {
  const { status, url } = useDocumentUrl(doc.id);
  const [expanded, setExpanded] = useState(false);
  const kind = kindOf(doc.mimeType);
  const Icon = KindIcon[kind];
  const previewable = status === 'ready' && url && kind !== 'other';
  return <article className="doc-tile">
    <div className={`doc-preview ${kind}`}>
      {status === 'loading' && <Skeleton width="100%" height="100%" radius={0} />}
      {status === 'missing' && <div className="doc-placeholder"><span><Icon size={26} /></span><strong>{labels.unavailable}</strong><small>{labels.sampleRecord}</small></div>}
      {status === 'ready' && url && kind === 'image' && <img src={url} alt={doc.fileName} loading="lazy" />}
      {status === 'ready' && url && kind === 'pdf' && <><div className="doc-placeholder pdf-back" aria-hidden="true"><span><Icon size={26} /></span><strong>PDF</strong></div><iframe src={`${url}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`} title={doc.fileName} tabIndex={-1} aria-hidden="true" /></>}
      {status === 'ready' && kind === 'other' && <div className="doc-placeholder"><span><Icon size={26} /></span><strong>{doc.fileName.split('.').pop()?.toUpperCase()}</strong></div>}
      {previewable && <button type="button" className="doc-preview-hit" onClick={() => setExpanded(true)} aria-label={`${labels.open}: ${doc.fileName}`}><span><Maximize2 size={16} /></span></button>}
      <span className="doc-kind-badge">{kind === 'other' ? (doc.fileName.split('.').pop() ?? 'FILE').toUpperCase() : kind === 'pdf' ? 'PDF' : 'IMG'}</span>
    </div>
    <div className="doc-info">
      <strong title={doc.fileName}>{doc.fileName}</strong>
      <div className="doc-meta"><span className="doc-chip">{categoryLabel ?? doc.category}</span><span>{formatFileSize(doc.sizeBytes)}</span>{dateLabel && <span>{dateLabel}</span>}</div>
      <div className="doc-actions">
        {previewable && <button type="button" onClick={() => setExpanded(true)}><Maximize2 size={14} />{labels.open}</button>}
        {status === 'ready' && url && <a href={url} download={doc.fileName}><Download size={14} />{labels.download}</a>}
      </div>
    </div>
    {expanded && url && createPortal(<DocumentLightbox url={url} kind={kind} name={doc.fileName} closeLabel={labels.close} onClose={() => setExpanded(false)} />, window.document.body)}
  </article>;
}
