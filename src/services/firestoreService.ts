import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { SAMPLE_PROJECT_CONTENT } from '../data/defaultKnowledge';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  db,
  handleFirestoreError,
} from '../firebase';
import type {
  KnowledgeSource,
  KnowledgeSourceType,
  SalesInquiry,
  SalesInquiryStatus,
} from '../types';

const KNOWLEDGE_COLLECTION = 'knowledge_sources';
const KNOWLEDGE_BLOBS_COLLECTION = 'knowledge_blobs';
const KNOWLEDGE_CHUNKS_SUBCOLLECTION = 'chunks';
const INQUIRIES_COLLECTION = 'sales_inquiries';
const ADMINS_COLLECTION = 'admins';

// Blueprint-enforced bounds matching firebase-blueprint.json & firestore.rules
export const MAX_TITLE_LEN = 200;
export const MAX_CONTENT_LEN = 500000;
export const MAX_FILENAME_LEN = 255;
export const MIN_BROCHURE_URL_LEN = 8;
export const MAX_BROCHURE_URL_LEN = 1000;
export const MAX_PDF_BLOB_BYTES = 20 * 1024 * 1024; // 20 MB original PDF limit
export const PDF_CHUNK_RAW_BYTES = 450000; // Divisible by 3 -> 600,000 base64 chars per chunk
export const MAX_PDF_CHUNKS = 60;
export const MAX_INQUIRY_NAME_LEN = 120;
export const MAX_INQUIRY_CONTACT_LEN = 160;
export const MAX_INQUIRY_UNIT_LEN = 120;
export const MAX_INQUIRY_NOTES_LEN = 2000;

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') {
    return val;
  }
  return new Date().toISOString();
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const step = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function sanitizeBrochureUrl(raw?: string): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) {
    return undefined;
  }
  if (
    trimmed.length < MIN_BROCHURE_URL_LEN ||
    trimmed.length > MAX_BROCHURE_URL_LEN ||
    !/^https?:\/\/.+/i.test(trimmed)
  ) {
    throw new Error(
      'Brochure download URL must start with http:// or https:// and be under 1,000 characters.'
    );
  }
  return trimmed;
}

function mapKnowledgeDoc(id: string, data: Record<string, unknown>): KnowledgeSource {
  const content = typeof data.content === 'string' ? data.content : '';
  return {
    id,
    title: typeof data.title === 'string' ? data.title : 'Untitled Source',
    type: data.type === 'pdf' ? 'pdf' : 'note',
    content,
    charCount: typeof data.charCount === 'number' ? data.charCount : content.length,
    pageCount: typeof data.pageCount === 'number' ? data.pageCount : undefined,
    fileName: typeof data.fileName === 'string' ? data.fileName : undefined,
    brochureUrl: typeof data.brochureUrl === 'string' ? data.brochureUrl : undefined,
    hasPdfBlob: typeof data.hasPdfBlob === 'boolean' ? data.hasPdfBlob : undefined,
    isActive: Boolean(data.isActive),
    isSample: Boolean(data.isSample),
    authorId: typeof data.authorId === 'string' ? data.authorId : '',
    addedAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapInquiryDoc(id: string, data: Record<string, unknown>): SalesInquiry {
  const rawStatus = data.status;
  const status: SalesInquiryStatus =
    rawStatus === 'contacted' || rawStatus === 'scheduled' || rawStatus === 'closed'
      ? rawStatus
      : 'new';

  return {
    id,
    name: typeof data.name === 'string' ? data.name : '',
    contact: typeof data.contact === 'string' ? data.contact : '',
    preferredUnit: typeof data.preferredUnit === 'string' ? data.preferredUnit : '',
    notes: typeof data.notes === 'string' ? data.notes : '',
    status,
    submittedAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function checkIsAdminUser(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) {
    return false;
  }
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }
  const path = `${ADMINS_COLLECTION}/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, user.uid));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export function subscribeActiveKnowledgeSources(
  onUpdate: (sources: KnowledgeSource[]) => void,
  onError: (err: Error) => void
): () => void {
  const q = query(
    collection(db, KNOWLEDGE_COLLECTION),
    where('isActive', '==', true)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapKnowledgeDoc(d.id, d.data()))
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, KNOWLEDGE_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeAllKnowledgeSources(
  onUpdate: (sources: KnowledgeSource[]) => void,
  onError: (err: Error) => void
): () => void {
  const colRef = collection(db, KNOWLEDGE_COLLECTION);

  return onSnapshot(
    colRef,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapKnowledgeDoc(d.id, d.data()))
        .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, KNOWLEDGE_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createKnowledgeSource(params: {
  id?: string;
  title: string;
  type: KnowledgeSourceType;
  content: string;
  pageCount?: number;
  fileName?: string;
  brochureUrl?: string;
  hasPdfBlob?: boolean;
  isActive?: boolean;
  isSample?: boolean;
  authorId: string;
}): Promise<string> {
  const docId =
    params.id ||
    `${params.type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const sanitizedTitle = params.title.trim().slice(0, MAX_TITLE_LEN);
  const sanitizedContent = params.content.trim().slice(0, MAX_CONTENT_LEN);
  const cleanBrochureUrl = sanitizeBrochureUrl(params.brochureUrl);

  if (!sanitizedTitle || !sanitizedContent) {
    throw new Error('Title and content are required.');
  }

  const payload: Record<string, unknown> = {
    title: sanitizedTitle,
    type: params.type,
    content: sanitizedContent,
    charCount: sanitizedContent.length,
    isActive: params.isActive ?? true,
    authorId: params.authorId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (params.pageCount !== undefined && params.pageCount >= 1) {
    payload.pageCount = Math.min(Math.floor(params.pageCount), 5000);
  }
  if (params.fileName) {
    payload.fileName = params.fileName.trim().slice(0, MAX_FILENAME_LEN);
  }
  if (cleanBrochureUrl) {
    payload.brochureUrl = cleanBrochureUrl;
  }
  if (params.hasPdfBlob !== undefined) {
    payload.hasPdfBlob = params.hasPdfBlob;
  }
  if (params.isSample !== undefined) {
    payload.isSample = params.isSample;
  }

  const path = `${KNOWLEDGE_COLLECTION}/${docId}`;
  try {
    await setDoc(doc(db, KNOWLEDGE_COLLECTION, docId), payload);
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteKnowledgeBlob(sourceId: string): Promise<void> {
  const blobRef = doc(db, KNOWLEDGE_BLOBS_COLLECTION, sourceId);
  try {
    const snap = await getDoc(blobRef);
    if (snap.exists()) {
      const data = snap.data();
      const count = typeof data.chunkCount === 'number' ? Math.min(data.chunkCount, MAX_PDF_CHUNKS) : 0;
      const batchSize = 10;
      for (let start = 0; start < count; start += batchSize) {
        const end = Math.min(start + batchSize, count);
        const deletions: Promise<void>[] = [];
        for (let idx = start; idx < end; idx++) {
          deletions.push(
            deleteDoc(
              doc(db, KNOWLEDGE_BLOBS_COLLECTION, sourceId, KNOWLEDGE_CHUNKS_SUBCOLLECTION, String(idx))
            )
          );
        }
        await Promise.all(deletions);
      }
      await deleteDoc(blobRef);
    }
  } catch {
    // Best-effort cleanup
  }
}

export async function uploadOriginalPdfBlob(
  sourceId: string,
  file: File,
  onProgress?: (completedChunks: number, totalChunks: number) => void
): Promise<void> {
  if (file.size < 1) {
    throw new Error('The selected PDF file appears to be empty.');
  }
  if (file.size > MAX_PDF_BLOB_BYTES) {
    throw new Error(
      'PDF exceeds the 20 MB direct storage limit. You can paste an External Brochure Download URL instead.'
    );
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkPayloads: string[] = [];

  for (let offset = 0; offset < bytes.length; offset += PDF_CHUNK_RAW_BYTES) {
    const slice = bytes.subarray(offset, Math.min(offset + PDF_CHUNK_RAW_BYTES, bytes.length));
    chunkPayloads.push(uint8ArrayToBase64(slice));
  }

  if (chunkPayloads.length < 1 || chunkPayloads.length > MAX_PDF_CHUNKS) {
    throw new Error('PDF exceeds maximum chunk capacity.');
  }

  // Remove any previous blob chunks cleanly first
  await deleteKnowledgeBlob(sourceId);

  const cleanName = file.name.trim().slice(0, MAX_FILENAME_LEN) || 'brochure.pdf';
  const blobPath = `${KNOWLEDGE_BLOBS_COLLECTION}/${sourceId}`;

  try {
    await setDoc(doc(db, KNOWLEDGE_BLOBS_COLLECTION, sourceId), {
      fileName: cleanName,
      mimeType: 'application/pdf',
      byteSize: file.size,
      chunkCount: chunkPayloads.length,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, blobPath);
  }

  // Write chunks in parallel batches of 5 (parent exists, satisfying Master Gate)
  const batchSize = 5;
  for (let start = 0; start < chunkPayloads.length; start += batchSize) {
    const end = Math.min(start + batchSize, chunkPayloads.length);
    const writes: Promise<void>[] = [];
    for (let idx = start; idx < end; idx++) {
      const chunkDocRef = doc(
        db,
        KNOWLEDGE_BLOBS_COLLECTION,
        sourceId,
        KNOWLEDGE_CHUNKS_SUBCOLLECTION,
        String(idx)
      );
      writes.push(
        setDoc(chunkDocRef, {
          index: idx,
          data: chunkPayloads[idx],
          createdAt: serverTimestamp(),
        })
      );
    }
    try {
      await Promise.all(writes);
      onProgress?.(end, chunkPayloads.length);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `${blobPath}/chunks`);
    }
  }
}

export async function attachOriginalPdfToSource(
  sourceId: string,
  file: File,
  onProgress?: (completedChunks: number, totalChunks: number) => void
): Promise<void> {
  await uploadOriginalPdfBlob(sourceId, file, onProgress);

  const path = `${KNOWLEDGE_COLLECTION}/${sourceId}`;
  try {
    await updateDoc(doc(db, KNOWLEDGE_COLLECTION, sourceId), {
      hasPdfBlob: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function getOriginalPdfBlob(
  sourceId: string
): Promise<{ fileName: string; bytes: Uint8Array } | null> {
  const blobPath = `${KNOWLEDGE_BLOBS_COLLECTION}/${sourceId}`;
  try {
    const snap = await getDoc(doc(db, KNOWLEDGE_BLOBS_COLLECTION, sourceId));
    if (!snap.exists()) {
      return null;
    }

    const meta = snap.data();
    const fileName = typeof meta.fileName === 'string' ? meta.fileName : 'brochure.pdf';

    // Backwards-compatible support if a legacy single-doc base64Data exists
    if (typeof meta.base64Data === 'string') {
      return { fileName, bytes: base64ToUint8Array(meta.base64Data) };
    }

    const chunkCount = typeof meta.chunkCount === 'number' ? meta.chunkCount : 0;
    if (chunkCount < 1 || chunkCount > MAX_PDF_CHUNKS) {
      return null;
    }

    const decodedChunks: Uint8Array[] = new Array(chunkCount);
    let totalBytes = 0;

    const batchSize = 10;
    for (let start = 0; start < chunkCount; start += batchSize) {
      const end = Math.min(start + batchSize, chunkCount);
      const reads: Promise<void>[] = [];
      for (let idx = start; idx < end; idx++) {
        reads.push(
          getDoc(
            doc(
              db,
              KNOWLEDGE_BLOBS_COLLECTION,
              sourceId,
              KNOWLEDGE_CHUNKS_SUBCOLLECTION,
              String(idx)
            )
          ).then((chunkSnap) => {
            if (!chunkSnap.exists()) {
              throw new Error(`Missing brochure chunk ${idx + 1} of ${chunkCount}.`);
            }
            const chunkData = chunkSnap.data();
            if (typeof chunkData.data !== 'string') {
              throw new Error(`Invalid brochure chunk ${idx + 1}.`);
            }
            const chunkBytes = base64ToUint8Array(chunkData.data);
            decodedChunks[idx] = chunkBytes;
            totalBytes += chunkBytes.length;
          })
        );
      }
      await Promise.all(reads);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of decodedChunks) {
      combined.set(chunk, offset);
      offset += chunk.length;
    }

    return { fileName, bytes: combined };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, blobPath);
  }
}

export async function updateKnowledgeSource(
  id: string,
  updates: { title: string; content: string; brochureUrl?: string; isActive: boolean }
): Promise<void> {
  const sanitizedTitle = updates.title.trim().slice(0, MAX_TITLE_LEN);
  const sanitizedContent = updates.content.trim().slice(0, MAX_CONTENT_LEN);
  const cleanBrochureUrl = sanitizeBrochureUrl(updates.brochureUrl);

  if (!sanitizedTitle || !sanitizedContent) {
    throw new Error('Title and content cannot be empty.');
  }

  const path = `${KNOWLEDGE_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, KNOWLEDGE_COLLECTION, id), {
      title: sanitizedTitle,
      content: sanitizedContent,
      charCount: sanitizedContent.length,
      brochureUrl: cleanBrochureUrl ? cleanBrochureUrl : deleteField(),
      isActive: updates.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleKnowledgeSourceActive(
  id: string,
  isActive: boolean
): Promise<void> {
  const path = `${KNOWLEDGE_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, KNOWLEDGE_COLLECTION, id), {
      isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteKnowledgeSource(id: string): Promise<void> {
  const path = `${KNOWLEDGE_COLLECTION}/${id}`;
  try {
    await deleteKnowledgeBlob(id);
    await deleteDoc(doc(db, KNOWLEDGE_COLLECTION, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedSampleKnowledgeSource(authorId: string): Promise<void> {
  await createKnowledgeSource({
    id: 'sample-aurelia-residences',
    title: 'The Aurelia Residences — Worli Project Dossier',
    type: 'note',
    content: SAMPLE_PROJECT_CONTENT,
    isActive: true,
    isSample: true,
    authorId,
  });
}

export async function submitSalesInquiry(input: {
  name: string;
  contact: string;
  preferredUnit: string;
  notes: string;
}): Promise<string> {
  const docId = `inq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `${INQUIRIES_COLLECTION}/${docId}`;

  const payload = {
    name: input.name.trim().slice(0, MAX_INQUIRY_NAME_LEN),
    contact: input.contact.trim().slice(0, MAX_INQUIRY_CONTACT_LEN),
    preferredUnit: input.preferredUnit.trim().slice(0, MAX_INQUIRY_UNIT_LEN),
    notes: input.notes.trim().slice(0, MAX_INQUIRY_NOTES_LEN),
    status: 'new',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, INQUIRIES_COLLECTION, docId), payload);
    return docId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeSalesInquiries(
  onUpdate: (inquiries: SalesInquiry[]) => void,
  onError: (err: Error) => void
): () => void {
  const colRef = collection(db, INQUIRIES_COLLECTION);

  return onSnapshot(
    colRef,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapInquiryDoc(d.id, d.data()))
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      onUpdate(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, INQUIRIES_COLLECTION);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateSalesInquiryStatus(
  id: string,
  status: SalesInquiryStatus
): Promise<void> {
  const path = `${INQUIRIES_COLLECTION}/${id}`;
  try {
    await updateDoc(doc(db, INQUIRIES_COLLECTION, id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSalesInquiry(id: string): Promise<void> {
  const path = `${INQUIRIES_COLLECTION}/${id}`;
  try {
    await deleteDoc(doc(db, INQUIRIES_COLLECTION, id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
