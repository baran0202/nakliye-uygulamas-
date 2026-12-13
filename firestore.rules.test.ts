/**
 * Phase 0 Security Rules Verification Spec ("Dirty Dozen" Payloads).
 * Validates that every adversarial payload violates the hardened ruleset invariants.
 */
export const dirtyDozenSecurityCases = [
  {
    name: '1. Shadow field injection on user profile create',
    path: '/users/user_1',
    operation: 'create',
    payload: { uid: 'user_1', displayName: 'Ali', role: 'customer', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Driver self-approval on create',
    path: '/drivers/drv_1',
    operation: 'create',
    payload: { driverId: 'drv_1', ownerUid: 'user_1', approvalStatus: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Spoofed ownerUid on driver create',
    path: '/drivers/drv_2',
    operation: 'create',
    payload: { driverId: 'drv_2', ownerUid: 'victim_uid', approvalStatus: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Client-fabricated timestamp on legal contract',
    path: '/contracts/ctr_1',
    operation: 'create',
    payload: { contractId: 'ctr_1', uid: 'user_1', scrolledToBottom: true, acceptedAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Unscrolled contract acceptance bypass',
    path: '/contracts/ctr_2',
    operation: 'create',
    payload: { contractId: 'ctr_2', uid: 'user_1', scrolledToBottom: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Cross-user PII read',
    path: '/users/victim_uid/private/pii',
    operation: 'get',
    payload: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Negative or non-numeric tariff poisoning',
    path: '/drivers/drv_1',
    operation: 'update',
    payload: { pricePerKm: -10 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Banned user attempting self-unban',
    path: '/users/user_1',
    operation: 'update',
    payload: { accountStatus: 'active', warningsCount: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Mutating terminal completed booking',
    path: '/bookings/bk_1',
    operation: 'update',
    payload: { totalPrice: 0, status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Invalid document ID poisoning',
    path: '/drivers/bad$id!space',
    operation: 'create',
    payload: {},
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Unverified admin email spoof',
    path: '/sosAlerts/sos_1',
    operation: 'list',
    payload: { emailVerified: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Unbounded paymentMethods array',
    path: '/drivers/drv_1',
    operation: 'update',
    payload: { paymentMethods: ['a', 'b', 'c', 'd', 'e', 'f'] },
    expected: 'PERMISSION_DENIED',
  },
] as const;
