# AuraEstate Firestore Security Specification

## 1. Data Invariants
1. **Knowledge Source Integrity**: Every `knowledge_sources/{sourceId}` document must pass strict schema validation (`title`, `type`, `content`, `charCount`, `isActive`, `authorId`, `createdAt`, `updatedAt`, plus optional `pageCount`, `fileName`, `brochureUrl`, `hasPdfBlob`, `isSample`). `authorId` and `createdAt` are immutable once created, and `updatedAt` must equal `request.time`.
2. **Original PDF Binary Integrity (`knowledge_blobs` + `chunks`)**: Original uploaded PDF files are stored in `knowledge_blobs/{blobId}` metadata (`byteSize <= 20971520`, `chunkCount` 1..60, `mimeType == 'application/pdf'`) with ordered binary chunks under `knowledge_blobs/{blobId}/chunks/{chunkId}` (`data.size() <= 650000`, `index` 0..59). Chunks enforce Master Gate existence on the parent `knowledge_blobs/{blobId}` document and block collection `list` scraping.
3. **Sales Inquiry Integrity (`sales_inquiries`)**: New inquiries must initialize with `status == 'new'` and server timestamps (`request.time`), and updates are strictly confined to `status` and `updatedAt` without mutating buyer contact fields.
4. **ID Poisoning & Shadow Field Defense**: All document target paths enforce `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and reject unexpected fields via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. Attack Payloads Rejected by Rules
1. **Shadow Field Injection on Knowledge Source**: Write to `/knowledge_sources/src-1` with extra ghost field `isVerified: true`.
2. **Invalid Brochure URL Scheme**: Write to `/knowledge_sources/src-2` with `brochureUrl: "javascript:alert(1)"`.
3. **Oversized PDF Blob Poisoning**: Write to `/knowledge_blobs/blob-1` with `byteSize: 50000000` or `chunkCount: 200`.
4. **Oversized Chunk Injection**: Write to `/knowledge_blobs/blob-1/chunks/0` with `data` > 650,000 chars.
5. **Orphan Chunk Creation**: Write to `/knowledge_blobs/nonexistent/chunks/0` when parent blob does not exist.
6. **Blob / Chunk Collection Scraping**: `list` query against `/knowledge_blobs` or `/knowledge_blobs/blob-1/chunks`.
7. **Non-PDF Blob MIME Spoofing**: Write to `/knowledge_blobs/blob-2` with `mimeType: "text/html"`.
8. **Client Timestamp Forgery**: `create` with `createdAt != request.time`.
9. **Immutable Field Mutation**: `update` on `/knowledge_sources/src-1` altering `createdAt` or `authorId`.
10. **Oversized ID Poisoning**: Write with a 200-character ID or invalid characters (`../bad`).
11. **Sales Inquiry Status Tampering on Create**: `create` on `/sales_inquiries/inq-1` with `status: "scheduled"`.
12. **Default-Deny Catch-All**: Any read or write to an undeclared collection path (e.g., `/admins/a1`).
