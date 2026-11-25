# AuraEstate Firestore Security Specification

## 1. Data Invariants
1. **Knowledge Source Integrity**: A `knowledge_sources/{sourceId}` document can only be created, edited, toggled, or deleted by a verified administrator (`isAdmin()`). `authorId` must equal `request.auth.uid` on creation and remain immutable on updates. `createdAt` must equal `request.time` on creation and remain immutable. `updatedAt` must equal `request.time` on creation and updates.
2. **Public Grounding Boundary**: Unauthenticated buyers can only read (`get` / `list`) `knowledge_sources` documents where `resource.data.isActive == true`. Paused documents (`isActive == false`) are strictly restricted to `isAdmin()`.
3. **PII Isolation (`sales_inquiries`)**: Buyer inquiries contain PII (`name`, `contact`). Unauthenticated or non-admin users can ONLY `create` a new inquiry with `status == 'new'` and server timestamps (`request.time`). They can NEVER `get`, `list`, `update`, or `delete` any inquiry. Only verified admins (`isAdmin()`) can read and update inquiry status.
4. **Admin Role Protection**: Non-admins can never create, modify, or delete `/admins/{adminId}` documents (preventing self-assigned admin privilege escalation).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Knowledge Write**: Unauthenticated user attempts `create` on `/knowledge_sources/src-1`.
2. **Non-Admin Knowledge Write**: Signed-in non-admin user (`other@example.com`) attempts `create` on `/knowledge_sources/src-2`.
3. **Unverified Admin Email Spoof**: Signed-in user with `email == 'wvinay1990@gmail.com'` but `email_verified == false` attempts `create` on `/knowledge_sources/src-3`.
4. **Shadow Field Injection on Knowledge Source**: Admin attempts `create` on `/knowledge_sources/src-4` with extra ghost field `isVerified: true`.
5. **Identity Spoofing on Knowledge Source**: Admin attempts `create` on `/knowledge_sources/src-5` with `authorId: "another-uid"`.
6. **Client Timestamp Forgery**: Admin attempts `create` on `/knowledge_sources/src-6` with client-forged `createdAt` != `request.time`.
7. **Immutable Field Mutation**: Admin attempts `update` on `/knowledge_sources/src-1` altering `createdAt` or `authorId`.
8. **Paused Document Read Leak**: Unauthenticated buyer attempts `get` or `list` on `/knowledge_sources` without `where('isActive', '==', true)` or on a paused document.
9. **Oversized ID Poisoning**: Attacker attempts `create` on `/knowledge_sources/` with a 200-character ID or invalid characters (`../bad`).
10. **PII Read Leak on Sales Inquiries**: Unauthenticated buyer or non-admin attempts `get` or `list` on `/sales_inquiries`.
11. **Sales Inquiry Status Tampering on Create**: Buyer attempts `create` on `/sales_inquiries/inq-1` with `status: "scheduled"` instead of `"new"`.
12. **Privilege Escalation on Admins**: Non-admin signed-in user attempts `create` on `/admins/{uid}` with `role: "admin"`.
