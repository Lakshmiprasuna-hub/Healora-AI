# Security Specification — VedaCare AI

## 1. Data Invariants
1. **Identity Integrity**: Users cannot self-assign `admin` privileges during registration; `admin` access requires either the verified bootstrapped runtime admin email (`lakshmiprasunakosimala@gmail.com` with `email_verified == true`) or an existing `/admins/{uid}` document.
2. **PII Isolation**: Patient profiles (`/patients/{uid}`), user accounts (`/users/{uid}`), and private doctor credentials (`/doctors/{doctorId}`) are strictly readable only by the record owner or an authorized administrator. Public browsing uses non-PII `/hospitals/{hospitalId}` and `/doctorProfiles/{doctorId}`.
3. **Doctor Verification Gate**: Doctors register with `verified: false` and `status: 'pending'`. Only an administrator can transition `verified` to `true` and publish `/doctorProfiles/{doctorId}`.
4. **Atomic Slot Locking**: An appointment booking creates both `/appointments/{appointmentId}` and `/appointmentSlots/{slotKey}` in a single Firestore batch/transaction. Duplicate bookings for the same doctor, date, and slot fail at the rule/database layer.
5. **Immutable Billing Integrity**: Only administrators or authorized backend-verified actions may confirm insurance coverage amounts or mark invoices `Paid`. Patients can read only their own invoices and insurance submissions.
6. **Audit & Agent State Enforcement**: AI agent pause/disable/enable mutations are restricted strictly to administrators. The server-side AI orchestrator blocks execution for any agent whose status is `paused` or `disabled`.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Privilege Escalation**: Creating `/users/attackerUid` with `{ role: "admin" }` → `PERMISSION_DENIED`.
2. **Doctor Self-Verification**: Creating `/doctors/docUid` with `{ verified: true, status: "active" }` → `PERMISSION_DENIED`.
3. **Spoofed Admin Email**: Reading `/patients/otherUid` with matching email but `email_verified: false` → `PERMISSION_DENIED`.
4. **Cross-Patient PII Read**: Reading `/patients/victimUid` as another authenticated patient → `PERMISSION_DENIED`.
5. **ID Poisoning**: Creating `/appointments/` with a 500-char ID containing invalid characters → `PERMISSION_DENIED`.
6. **Shadow Field Injection**: Updating `/patients/uid` with extra ghost field `{ isVerified: true }` → `PERMISSION_DENIED`.
7. **Appointment Owner Spoofing**: Creating `/appointments/apt1` with `patientId` != `request.auth.uid` → `PERMISSION_DENIED`.
8. **Double Booking**: Creating `/appointmentSlots/doc1_2026-12-22_1000` when already occupied → `PERMISSION_DENIED`.
9. **Unauthorized Insurance Approval**: Patient updating `confirmedCoverageAmount` or `reviewStatus: "verified"` on `/insuranceSubmissions/sub1` → `PERMISSION_DENIED`.
10. **Invoice Tampering**: Patient updating `dueAmount: 0` or `status: "Paid"` on `/invoices/inv1` → `PERMISSION_DENIED`.
11. **Agent State Tampering**: Non-admin updating `/agentConfigs/symptom-navigation-agent` to `status: "disabled"` → `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Unauthenticated or non-admin listing `/patients` or `/auditLogs` → `PERMISSION_DENIED`.
