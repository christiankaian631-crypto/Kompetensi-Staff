# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Profile Ownership & PII Isolation**: A `staff_profiles/{uid}` document belongs strictly to `uid == request.auth.uid` and contains PII (`email`). Only the verified owner or an authenticated verified admin (`christiankaian631@gmail.com` or document in `admins/{uid}`) may read or list it. Users cannot self-assign admin privileges via `staff_profiles`.
2. **Exam Attempt Integrity**: Every `exam_attempts/{attemptId}` document must have `userId == request.auth.uid` at creation, server-validated timestamps (`createdAt == request.time`, `updatedAt == request.time`), initial `reviewStatus == 'Pending Review'`, empty `managerNote`/`reviewedBy`, bounded numeric scores (`0 <= score <= 100`), and bounded `wrongTopics` array (`size() <= 20`). Staff cannot alter scores or `reviewStatus` after submission; only admins can verify or flag remedial status.
3. **Custom Question Governance**: Only verified admins may create, update, or delete `custom_questions/{questionId}`. Verified staff may only list active questions (`resource.data.isActive == true`).
4. **Path Hardening & Bounded Payloads**: Every single-document operation (`get`, `create`, `update`, `delete`) validates `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every string/array field enforces explicit `.size()` boundaries.

## 2. Dirty Dozen Adversarial Payloads
1. **Unauthenticated Create**: Creating an `exam_attempts` doc with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Creating a `staff_profiles` doc when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Exam**: Staff `userA` creating `exam_attempts` with `userId: "userB"` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Creating `exam_attempts` with an extra ghost key `isSuperAdmin: true` -> `PERMISSION_DENIED`.
5. **Client Timestamp Forgery**: Creating `exam_attempts` with a backdated `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
6. **Self-Verification Bypass**: Staff creating `exam_attempts` with `reviewStatus: "Verified"` -> `PERMISSION_DENIED`.
7. **Post-Submit Score Tampering**: Staff attempting to `update` their own `exam_attempts` doc to raise `totalScore` from 40 to 100 -> `PERMISSION_DENIED`.
8. **Cross-User PII Read**: Staff `userA` attempting `get` on `staff_profiles/userB` -> `PERMISSION_DENIED`.
9. **Blanket List Scraping**: Staff `userA` attempting `list` on `exam_attempts` without filtering by `userId == request.auth.uid` -> `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Creating `exam_attempts` with an oversized or invalid ID containing `/` or 1,500 chars -> `PERMISSION_DENIED`.
11. **Unbounded Array / Resource Exhaustion**: Submitting `wrongTopics` with 25 items or `staffName` > 100 chars -> `PERMISSION_DENIED`.
12. **Privilege Escalation on Question Bank**: Non-admin staff attempting to create or mutate `custom_questions` -> `PERMISSION_DENIED`.
