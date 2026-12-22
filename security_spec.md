# ResiScore Security Specification (Phase 0 — Payload-First TDD)

## 1. Data Invariants
1. **Admin Isolation**: Only verified admins (`luannahpaula@gmail.com` with `email_verified == true` or UIDs in `/admins/{uid}`) may create, update, delete, or view draft `/editais`. Students cannot self-assign admin privileges or write to `/admins`.
2. **PII Isolation**: `/users/{userId}` stores email and personal profile fields; reads and writes are strictly restricted to the owning user (`request.auth.uid == userId`) or verified admins. No blanket reads or unauthenticated access.
3. **Referential Integrity**: An `/analyses/{analysisId}` document cannot be created unless its `editalId` exists in `/editais/{editalId}` and is `'published'` (or caller is admin).
4. **Master Gate (Subcollection Sync)**: Every `/analyses/{analysisId}/certificates/{certificateId}` operation verifies parent `/analyses/{analysisId}` ownership (`getParentAnalysis(analysisId).data.userId == request.auth.uid`) and checks that the parent analysis is not locked (`status != 'completed'`).
5. **Terminal State Locking**: Once an analysis reaches `status == 'completed'`, non-admin updates to the analysis and mutations to its child certificates are rejected.
6. **Temporal & Schema Integrity**: Every `create` enforces `createdAt == request.time`, `updatedAt == request.time`, strict `hasAll` + `hasOnly` key allowlists, string `.size()` bounds, bounded list sizes (`criteria.size() <= 50`), and `isValidId()` regex validation on document IDs.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Self-Assigned Admin Escalation**: Student attempts `create` on `/admins/{studentUid}` with `{ email: "student@example.com", name: "Hacker", createdAt: serverTimestamp() }`.
2. **Shadow Field Injection on User Profile**: Student updates `/users/{uid}` injecting `{ role: "admin", isAdmin: true }`.
3. **Cross-User PII Read**: Authenticated Student A attempts `get` on `/users/{studentBUid}`.
4. **Student Creating Draft Edital**: Non-admin attempts `create` on `/editais/fake-edital`.
5. **Draft Edital Scraping**: Non-admin attempts `get` or `list` on `/editais` where `status == 'draft'`.
6. **Orphaned Analysis Creation**: Student creates `/analyses/orphan1` referencing non-existent `editalId: "does-not-exist"`.
7. **Identity Spoofing on Analysis**: Student A creates `/analyses/spoof1` with `userId: "studentB"`.
8. **Backdated Timestamp Attack**: Student creates `/analyses/time1` with client-supplied `createdAt: Timestamp(2020-01-01)`.
9. **Terminal State Bypass**: Student updates `/analyses/{completedId}` or adds a certificate under it after `status == 'completed'`.
10. **Cross-Tenant Certificate Injection**: Student A creates `/analyses/{studentBAnalysisId}/certificates/cert1`.
11. **Value Poisoning / Unbounded String**: Student updates certificate `reasoning` with a 5,000-character string exceeding `maxLength: 1500`.
12. **Unverified Email Spoofing**: Request with `token.email == 'luannahpaula@gmail.com'` and `token.email_verified == false` attempts admin write on `/editais/edital1`.
