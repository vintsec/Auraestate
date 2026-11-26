# AuraEstate Firestore Security Specification

## 1. Data Invariants
1. **Knowledge Source Integrity**: Every `knowledge_sources/{sourceId}` document must pass strict schema validation (`title`, `type`, `content`, `charCount`, `isActive`, `authorId`, `createdAt`, `updatedAt`, plus optional `pageCount`, `fileName`, `brochureUrl`, `hasPdfBlob`, `isSample`). `authorId` and `createdAt` are immutable once created, and `updatedAt` must equal `request.time`.
2. **Brochure Binary Integrity (`knowledge_blobs`)**: Uploaded PDF binaries stored in `knowledge_blobs/{blobId}` are immutable once created, strictly capped at `base64Data.size() <= 900000` (`byteSize <= 665600`), restricted to `mimeType == 'application/pdf'`, and readable only via single-document `get` (`allow list: if false`).
3. **Sales Inquiry Integrity (`sales_inquiries`)**: New inquiries must initialize with `status == 'new'` and server timestamps (`request.time`), and updates are strictly confined to `status` and `updatedAt` without mutating buyer contact fields.
4. **ID Poisoning & Shadow Field Defense**: All document target paths enforce `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars) and reject unexpected fields via `keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.

## 2. Attack Payloads Rejected by Rules
1. **Shadow Field Injection on Knowledge Source**: Write to `/knowledge_sources/src-1` with extra ghost field `isVerified: true`.
2. **Invalid Brochure URL Scheme**: Write to `/knowledge_sources/src-2` with `brochureUrl: "javascript:alert(1)"`.
3. **Oversized PDF Blob Poisoning**: Write to `/knowledge_blobs/blob-1` with `byteSize: 2000000` or `base64Data` > 900,000 chars.
4. **Blob Collection Scraping**: `list` query against `/knowledge_blobs`.
5. **Non-PDF Blob MIME Spoofing**: Write to `/knowledge_blobs/blob-2` with `mimeType: "text/html"`.
6. **Client Timestamp Forgery**: `create` with `createdAt != request.time`.
7. **Immutable Field Mutation**: `update` on `/knowledge_sources/src-1` altering `createdAt` or `authorId`.
8. **Oversized ID Poisoning**: Write with a 200-character ID or invalid characters (`../bad`).
9. **Sales Inquiry Status Tampering on Create**: `create` on `/sales_inquiries/inq-1` with `status: "scheduled"`.
10. **Sales Inquiry Contact Mutation on Update**: `update` on `/sales_inquiries/inq-1` altering `contact` or `name`.
11. **Blob Mutation**: `update` on `/knowledge_blobs/blob-1` attempting to swap PDF content.
12. **Default-Deny Catch-All**: Any read or write to an undeclared collection path (e.g., `/admins/a1`).
