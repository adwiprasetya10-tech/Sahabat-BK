# Security Specification — Sapa BK Firestore Rules

## 1. Data Invariants
1. Every document ID across all collections must match `^[a-zA-Z0-9_-]+$` and be between 1 and 128 characters.
2. Every document write (`create` and `update`) is restricted to explicitly allowlisted keys via `keys().hasAll(...) && keys().hasOnly(...)` — shadow/ghost fields are always rejected.
3. Every string field is bounded by explicit `.size()` checks to prevent resource exhaustion ("Denial of Wallet").
4. Enum fields (`role`, `status`, `bidangLayanan`, `jenis`, `kategori`, `actorRole`, `jenisKelamin`, `scopeMode`) strictly match allowed values.
5. Unmatched paths fall through to the global catch-all `match /{document=**} { allow read, write: if false; }`.

## 2. Dirty Dozen Payloads (Verified Denied)
1. **Shadow Field Injection on Student**: `{ id: 'stu-1', ..., isAdmin: true }` -> Rejected by `hasOnly(...)`.
2. **Shadow Field Injection on User**: `{ id: 'usr-1', ..., superRole: 'root' }` -> Rejected by `hasOnly(...)`.
3. **Invalid Role Escalation**: `{ ..., role: 'superadmin' }` -> Rejected by `role in ['admin', 'guru_bk', 'sekretaris', 'siswa']`.
4. **Oversized ID Poisoning**: Document ID > 128 chars or containing spaces/`$` -> Rejected by `isValidId()`.
5. **1MB String Flooding on BK Service**: `topik` > 240 chars or `uraianPermasalahan` > 3000 chars -> Rejected by `.size()`.
6. **Invalid Attendance Status Code**: `{ ..., status: 'BOLOS' }` -> Rejected by `status in ['H', 'S', 'I', 'A', 'D']`.
7. **Invalid BK Service Field**: `{ ..., bidangLayanan: 'Umum' }` -> Rejected by `bidangLayanan in ['Pribadi', 'Sosial', 'Belajar', 'Karir']`.
8. **Type Poisoning on Student Absen**: `{ ..., noAbsen: "satu" }` -> Rejected by `noAbsen is int` / `noAbsen is number`.
9. **Wrong Array Type on Guidance**: `{ ..., targetClasses: "XII-1" }` -> Rejected by `targetClasses is list`.
10. **Invalid Guestbook Category**: `{ ..., kategori: 'Anonim' }` -> Rejected by `kategori in [...]`.
11. **Missing Required Fields on ChatThread**: `{ id: 'thread-1', messages: [] }` -> Rejected by `hasAll(...)`.
12. **Arbitrary Unlisted Collection Access**: `/secret_tokens/tok-1` -> Rejected by global default-deny `/{document=**}`.
