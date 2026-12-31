# CuraNet Ecosystem Topology, Ripple Matrix & Module Contracts

Source: *CuraNet Ecosystem — Oceanic Engineering & Interconnection Guide* (pages 1–11).
*(Note: Section 2 "System Interconnection Map" had no rendered diagram in the source PDF.)*

## 1. Repository & Backend Topology

All **three** repositories share **one** Supabase project: **CuraNet Ethiopia** — ref `flkjuhdbkcctmsajzxta`.

| Repository | GitHub Remote | Branch | Hosting / Runtime | Owns |
| :--- | :--- | :--- | :--- | :--- |
| `curanet-superadmin` | `https://github.com/Simon-Ahmed/CuraNet_Owners` | `master` | Supabase (`flkjuhdbkcctmsajzxta`) | Super Admin portal, **all** SQL migrations (`supabase/migrations/`), **all** SQL test suites (`supabase/tests/`), **all** Deno Edge Functions (`supabase/functions/`) |
| `curanet-hms` | `https://github.com/Simon-Ahmed/curanet-hms` | `main` | Vercel (`https://curanet-hms.vercel.app`) | Hospital Portal & HMS React/Vite/TS web app (`src/`) |
| `CuraNet_APP` | `https://github.com/Simon-Ahmed/patient-app` | `main` | Expo SDK 54 / RN 0.81.5 / Expo Router v6 | Patient mobile app (`app/`, `components/`, `services/`, `lib/`, plus teammate's `server/`) |

> **Branch note (`CuraNet_APP`):** Earlier branch `feature/simplified-booking` (`75be68e`) holds standalone Module 6 mobile screens (`my-hospitals`, `activate`, `link-request`, `link-status`, `family`). `main` currently holds the teammate's Phase 1–4 medical-record app (`0e6147e`) plus the cross-hospital consent screen (`app/record-sharing.tsx`, `0d2a313`).

### Key Rule on Keys & Secrets
- **Never** put `SUPABASE_SERVICE_ROLE_KEY`, Resend keys, AfroMessage/Twilio keys, or any admin secret into `curanet-hms` or `CuraNet_APP`.
- Both frontends use only the public anon key + the logged-in user's JWT session.
- All privileged operations, cross-table mutations, external API calls (email/SMS), activation codes, merges, and cross-hospital reads happen inside **Supabase Edge Functions** or **`SECURITY DEFINER` RPCs**.

---

## 2. Complete Settings Ripple Matrix

| Setting Changed | What MUST Update Immediately | What MUST Stay Immutable | Who Is Notified |
| :--- | :--- | :--- | :--- |
| Hospital name | Login, sidebar, new receipts, reports, ID previews, registration page, invite email, Amharic SMS, mobile hospital cards | Issued/paid receipts & signed docs (`hospital_name_snapshot`) | All staff |
| Logo | Login, sidebar, new printouts, new ID cards, invite emails, mobile hospital cards | Already-printed cards & issued invoice `logo_url_snapshot` | Admin |
| Brand colour | Sidebar highlight, primary buttons, ID card accent, registration header, mobile card accent (checked for readable contrast) | **All** status, warning, and danger colours | Nobody |
| Add branch | Branch lists in staff, booking, stock, registration, and reports | Existing records | Admin |
| Deactivate branch | Hidden from new choices; staff & open bookings must be moved first | Historical records | Affected staff & patients |
| Rename department | Staff profiles, booking, queue, registration, reports | Signed clinical documents | Department staff |
| Change department head | Pending approvals move to the new head | Past approval decisions | Old & new head |
| Remove head (no replacement) | Workflows require another reviewer or flag `"No reviewer"` | Completed requests | Admin |
| Add beds / bed out of service | Bed map, occupancy stats, greyed-out/unassignable bed | Past stays & occupancy history | Ward staff |
| Working hours | Available appointment slots & reminders | Existing bookings (flagged) | Reception & patients |
| Add holiday | Blocks **routine** bookings (`INSERT` & `UPDATE` trigger), keeps **emergency (`urgency='red'`)** OPEN | Existing history | Affected patients |
| Change service price | New charges from `effective_from` via `get_effective_service_price()` | Old/paid invoices (never retroactively repriced) | Cashiers |
| Turn off payment method | Hidden at cashier & mobile app payment screens | Past receipts | Cashiers |
| MRN / Staff ID format | Newly generated IDs only (`generate_unique_mrn`) | Existing MRNs & Staff IDs | Admin |
| Vital alert limits | New vital readings flagged using new limits | Old readings keep original flags | Clinical staff |
| Critical lab rules | New results & pending results rechecked | Released/verified lab results | Lab & doctors |
| Templates | New printouts & messages | Already-issued documents | Nobody |

---

## 3. Deep Dive: How Each Built Module Connects

### Module 1 — Users & Staff (`src/users/` <-> `staff-admin`)
- Creates staff in `auth.users`, `institution_memberships`, and `hospital_staff_directory` (server-generated unique Staff ID, never reused).
- Validation enforced on **both** form and server/DB: searchable Nationality (default Ethiopian), Fayda FIN (12 digits) for Ethiopians / Passport for non-Ethiopians, Ethiopian mobile format (`09`/`07...` / `+2519`/`7...`), English/Amharic names only, DOB >= 18 (interns included), contract end > start, licence expiry > issue (expired warning), realistic graduation/experience, job title filtered by role, qualification dropdown.
- Tracks `last_login_at` on every sign-in (moving `Invited -> Active`).
- **Connection to future modules:** HR, Rostering, Attendance, Payroll, Approvals (delegates/approvers/department heads), and clinical sign-offs all reference `hospital_staff_directory.id` / `user_id` and respect `status` (`active` vs `suspended`).

### Module 2 — Roles & Permissions (`src/roles/` <-> `roles-admin`)
- Tables: `roles`, `permissions`, `role_permissions` (with `data_reach`: `own_patients` | `own_department` | `own_branch` | `whole_hospital` + required `reason` for sensitive actions), `staff_roles` (with optional temporary `end_at`), `role_history`.
- **Connection to future modules:**
  - Every new module **must** seed its permissions into `public.permissions` (`<module_id>.view`, `.create`, `.edit`, `.approve`, `.export`, etc. with `is_sensitive` flagged).
  - Never create a separate role-check table — always call `has_module_action()` / `user_has_granular_permission()` / `assertActiveHospitalMember()`.
  - Multiple roles on one person union permissions together, while hard blocks (self-approval, audit edit/delete, unlicensed diagnose/prescribe, nurse prohibitions) **always** win.
  - Turning off a module makes its permissions inactive **without deleting them**.

### Module 3 — Settings & Impact (`src/settings/` <-> `settings-admin`)
- Central source of truth for `hospital_settings`, branches, departments, wards/beds, working hours, `hospital_holidays`, `service_prices` (`get_effective_service_price`), `payment_methods`, `lab_critical_rules`, vital limits, and document/message templates (`settings_history` keeps every version; Restore creates a new version).
- **Connection to future modules:**
  - Any fee/charge must call `get_effective_service_price(hospital_id, service_code, service_date)` on the **server**.
  - Any routine scheduling/booking must let the DB `block_routine_holiday_booking()` trigger run (keeping emergency `'red'` open).
  - Any clinical alert/vital/lab check must read hospital-configured limits, never hardcoded numbers.
  - Any print/email/SMS template must pull live `hospital_name`, `logo_url`, and `brand_color` (and snapshot them at issue time).

### Module 4 — Approvals (`src/approvals/` <-> `approvals-admin`)
- Tables: `workflows`, `workflow_steps`, `approval_requests` (`APR-2026-0001`), `approval_actions`, `delegations`, attachments, comments.
- **Connection to future modules:** Any action needing a second person **must** submit through Module 4 instead of self-approving:
  - Billing: Discount, Fee waiver, Refund (no "Approve all" on refunds/waivers; refund creates a cashier handover task — money only recorded paid when handed over).
  - Procurement: Purchase request -> creates PO on approval.
  - Inventory: Stock adjustment -> updates quantity/value on approval.
  - HR: Staff leave -> marks roster absence & cover.
  - Users / Settings: Official detail change.
  - *Exception:* Lab result verification stays inside Laboratory; emergency care never waits for approval.
- Hard rules: requester can never approve their own request (routes to backup); open requests keep their original workflow snapshot; race conditions allow only the first decision.

### Module 5 — Audit Log (`src/audit/` <-> `audit-admin` + `_shared/audit.ts`)
- Tables: `audit_events` (append-only), `audit_reviews`, `audit_saved_views`, `audit_alert_rules`, `audit_alerts`.
- Every Edge Function imports `recordAudit` and `extractRequestMeta` from `supabase/functions/_shared/audit.ts`.
- `_shared/audit.ts` automatically scrubs passwords, API keys, Bearer tokens, reset links, and cookies via `scrubSecrets()`.
- **CRITICAL:** `audit_events.actor_type` has a Postgres CHECK constraint allowing **only** `'platform_admin' | 'institution' | 'system'`. Never pass `'patient'` or `'nurse'` as `actorType` (put `'patient'` / `'nurse'` in `actorRole`).
- Never record plaintext activation codes or OTPs in `newValue` / `metadata`.
- Never expose Edit or Delete buttons on audit logs.

### Module 6 — Patient Registration, App Account & Cross-Hospital Consent (`src/patients/` + `CuraNet_APP` <-> `patient-registration-admin`)
- **Strict table separation (one shared Supabase project, separate tables, no secret keys in app):**
  - *Patient side (read only by `auth.uid()`):* `patient_accounts`, `dependants` (auto `needs_adult_review` trigger at age 18+), `app_consents` (append-only), `hospital_cards` (read mirror updated only by server functions; shows each hospital's own live name/logo/brand colour and corrected name/DOB/MRN).
  - *Hospital side (tenant-isolated):* `clinical_patients` (unique 12-digit `fayda_fin` per hospital; `email`, `invite_email_status`, `invite_sms_status`, `client_request_id`, `registration_route`, `is_temporary_mrn`, `is_incomplete`, `mother_patient_id`, `deceased_at`, `merged_into_patient_id`), `link_requests` (`new_registration`, `link_existing`, `correction`, `profile_update`; `matched_patient_id` **never** exposed to patients), `activation_codes` (SHA-256 hashed, single-use, expiring, 5-attempt lockout, zero `SELECT` for `anon`/`authenticated`), `patient_merges` (immutable), `consents` (immutable), `patient_qr_tokens` (15-min hashed opaque `CNQ-...` codes — zero PII inside).
  - *Server-only bridge:* `patient_links` (all `anon`/`authenticated` grants revoked — only Edge Functions / `SECURITY DEFINER` RPCs read or write it).
- **All 6 registration routes:**
  1. App-first signup -> link request -> reception verifies ID -> creates or links MRN.
  2. Reception-first (`RegisterPatientPage.tsx` full-page 3-step flow: Search -> 8-section Form -> Invite & MRN Receipt) -> sends live-branded Resend email (`_shared/email.ts`) + Amharic SMS (`_shared/sms.ts`, AfroMessage/Twilio or honest `not_configured` + copyable SMS / `sms:` link) + one-time `CN-XXXXXX` code.
  3. Existing app account -> reception invites using **12-digit Fayda FIN only** (never phone alone) -> patient clicks **Accept link**.
  4. Emergency -> minimal form, no phone/account required -> `TMP-...` MRN under **Incomplete**.
  5. Newborn / Child -> mother's record **Add newborn** -> own MRN linked via `mother_patient_id`.
  6. Multi-hospital -> one app account holds separate MRNs & separate `hospital_cards` at Hospital A and Hospital B.
- **Bidirectional non-overwrite sync:**
  - Patient edits phone/address in app -> creates `profile_update` request in `link_requests`; reception clicks **Accept update** (never silently overwrites `clinical_patients`).
  - Hospital edits name/DOB/details -> updates `hospital_cards` for **that hospital only** (never overwrites `patient_accounts` or other hospitals' cards).
  - `merge_patients_atomic()` -> moves appointments, vitals, allergies, history, nursing notes, consents, dependants, unused activation codes, and active `patient_links` + `hospital_cards.mrn` to the kept MRN; keeps original `patient_mrn` on paid invoices; marks duplicate `status = 'merged'` (never deletes).
  - Deceased -> blocks future `clinical_appointments` booking (`block_inactive_patient_booking`) and stops app reminders (`reminders_active = false`).
  - Network failure -> shows orange **Sync pending** with **Retry**; `client_request_id` unique indexes guarantee retrying never creates a second MRN or duplicate request.
- **Cross-hospital record sharing consent (`record_share_requests`):**
  - Default = **strictly locked**. Hospital B cannot see Hospital A's medical records even if the patient is linked to both.
  - Clinician (must pass `caller_can_view_clinical_info`) submits `request_external_records` with required reason + duration (`24h` / `7d` / `30d` / until revoked). `source_hospital_id` stays `NULL` while pending (zero privacy leak).
  - Patient opens `app/record-sharing.tsx` -> chooses which linked hospital to share -> **Approve / Decline / Revoke immediately**.
  - `get_external_records` only reads from `source_hospital_id` while `status = 'approved'` and unexpired, tags rows with live source hospital name, and logs `EXTERNAL_RECORD_VIEWED`.

### Live Clinical & Billing Core (`src/core/` & `src/nurse/`)
- `clinical_patients`, `clinical_appointments`, `billing_invoices` run live on Supabase with Realtime sync (no `hmsStore` sample data).
- `billing_invoices_paid_appt_uniq` prevents double-charging an already-paid appointment.
- **Nurse hard prohibitions** (enforced in DB + UI): never diagnose, prescribe, change a doctor's order, verify lab results, approve discharge, or change bills.

---

## 4. App & QR Landmines

- **Dual backend inside `CuraNet_APP` `main` (`0e6147e`):** Teammate added Express `server/index.js` (defaults to `http://localhost:4000` / `http://10.0.2.2:4000`) plus `server/supabase*.sql` (`public.patients`, `public.clinical_visits`, `public.vital_signs`, `public.allergies`, `patient_medical_history`, `patient_procedures`, `patient_documents`, `patient_immunizations`, `patient_medications`, `patient_digital_prescriptions`, `patient_medication_dose_logs`). No table-name collisions with HMS, **however**:
  1. `server/supabase.sql`'s `on_auth_user_created` trigger inserts a row into `public.patients` for **every new `auth.users` row** — including doctors, nurses, and admins on this shared Supabase project. Filter by user metadata before running in production.
  2. `POST /api/prescriptions/:id/dispense` in `server/index.js` currently lets a patient mark their own prescription (including controlled drugs) as dispensed — only a verified pharmacist may dispense.
  3. `clinical_visits.hospital_name` is plain text — wire it to `hospital_id` + live `hospital_settings` before treating as integrated.
  4. `record-sharing.tsx` calls `patient-registration-admin` using `supabase.auth` session, requiring login to be unified onto Supabase Auth.
- **`RealQRCode.tsx`:** Renders a visual deterministic hash SVG, **not** an ISO-scannable QR encoder yet. The rotating `CNQ-...` token itself is real, hashed, 15-min TTL, and contains zero PII; reception uses copy/type lookup until an ISO QR library is added.
