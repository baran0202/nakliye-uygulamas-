# Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants
1. **PII Isolation**: Phone numbers, T.C. Kimlik verification digits, and selfie flags live exclusively in `/users/{userId}/private/pii` and are readable/writable only by `userId == request.auth.uid` or verified `isAdmin()`.
2. **No Self-Assigned Privileges**: A user cannot grant themselves `admin` status, approve their own driver documents (`approvalStatus: 'approved'`), reset their `warningsCount`, or lift a `banned` account status.
3. **Immutable Audit Records**: `/contracts/{contractId}` records (`driver_onboarding_agreement` and `son_hak_apology_commitment`) require `scrolledToBottom == true`, `acceptedAt == request.time`, and are immutable after creation (no client update or delete).
4. **Terminal State Locking**: Once a booking reaches `status == 'completed'` or `status == 'cancelled'`, non-admin clients cannot mutate it. Once an SOS alert reaches `status == 'resolved'`, non-admin clients cannot mutate it.
5. **Strict Temporal & Key Integrity**: Every `create` enforces `createdAt == request.time` and exact allowed keys (`hasAll` + `hasOnly`). Every `update` validates the full entity shape via `isValid[Entity](incoming())` and strictly allowlists changed keys via `affectedKeys().hasOnly(...)`.
6. **Verified Identity**: All write operations require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on User Create**: Adding `isAdmin: true` to `/users/{uid}`.
2. **Self-Approval on Driver Create**: Creating `/drivers/{id}` with `approvalStatus: 'approved'` instead of `'pending'`.
3. **Spoofed Driver Owner UID**: Creating `/drivers/{id}` with `ownerUid: 'victim_uid'` while signed in as `attacker_uid`.
4. **Backdated Contract Timestamp**: Creating `/contracts/{id}` with a client-fabricated past timestamp instead of `request.time`.
5. **Unscrolled Contract Bypass**: Creating `/contracts/{id}` with `scrolledToBottom: false`.
6. **PII Cross-User Read**: Reading `/users/{victimUid}/private/pii` as `attackerUid`.
7. **Driver Tariff Value Poisoning**: Updating `pricePerKm` to `-50` or a string `'free'`.
8. **Banned User Self-Unban**: Updating `/users/{uid}` from `accountStatus: 'banned'` to `'active'`.
9. **Booking Terminal State Tampering**: Updating a `completed` booking's `totalPrice` or `status`.
10. **ID Poisoning**: Writing to `/drivers/invalid$id!with*spaces` or a 200-char ID.
11. **Unverified Admin Email Spoof**: Accessing admin routes with matching email but `email_verified: false`.
12. **Unbounded Array Exhaustion**: Sending `paymentMethods` with 50 items instead of `<= 5`.
