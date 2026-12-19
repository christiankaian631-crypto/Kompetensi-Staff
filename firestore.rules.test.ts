/**
 * Security Rules Specification Verification Tests (Dirty Dozen)
 * Run against Firebase Rules Unit Testing / Emulator when configured.
 */
export const dirtyDozenSecuritySpec = [
  { name: 'Unauthenticated create on exam_attempts', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write on staff_profiles', expected: 'PERMISSION_DENIED' },
  { name: 'Identity spoofing (userId != auth.uid) on exam_attempts', expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field injection (isSuperAdmin: true) on exam_attempts', expected: 'PERMISSION_DENIED' },
  { name: 'Client timestamp forgery (createdAt != request.time)', expected: 'PERMISSION_DENIED' },
  { name: 'Self-verification bypass (reviewStatus: Verified) by non-admin', expected: 'PERMISSION_DENIED' },
  { name: 'Post-submit score tampering by staff user', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read on staff_profiles', expected: 'PERMISSION_DENIED' },
  { name: 'Unscoped blanket list query on exam_attempts by non-admin', expected: 'PERMISSION_DENIED' },
  { name: 'Path ID poisoning (>128 chars or invalid chars)', expected: 'PERMISSION_DENIED' },
  { name: 'Unbounded array (>20 wrongTopics) or oversized string', expected: 'PERMISSION_DENIED' },
  { name: 'Non-admin write to custom_questions bank', expected: 'PERMISSION_DENIED' },
];
