# CuraNet Exact Reference Catalog

Source: *CuraNet Ecosystem — Oceanic Engineering & Interconnection Guide* (pages 12–13, 15).

## 1. Edge Functions (`curanet-superadmin/supabase/functions/`)

1. `staff-admin` — Module 1 (Users, invites, validation, suspend + revoke sessions)
2. `roles-admin` — Module 2 (Roles, permissions, licence guards, staff assignment, temp access)
3. `settings-admin` — Module 3 (Settings saves, impact previews, history/restore)
4. `approvals-admin` — Module 4 (Workflows, requests, decisions, delegations, escalation)
5. `audit-admin` — Module 5 (Filtered audit reads, reviews, alerts, logged exports)
6. `patient-registration-admin` — Module 6 (`index.ts` + `helpers.ts`: registration, email/Amharic SMS invite, activation codes, `hospital_cards`, `profile_update`, QR lookup, merge, deceased, cross-hospital consent)
7. `onboarding-admin` / `onboarding-submit` / `redeem-invitation` / `hms-access` — Hospital onboarding & licensing

## 2. Shared Edge Helpers (`supabase/functions/_shared/`)

- `auth.ts` (`requireUser`, `assertActiveHospitalMember`, `revokeUserSessionsNow`)
- `audit.ts` (`recordAudit`, `scrubSecrets`, `extractRequestMeta`)
- `crypto.ts` (`sha256Hex`, `escapeHtml`)
- `email.ts` (Resend + `sendPatientAppInviteEmail`)
- `sms.ts` (AfroMessage/Twilio + `buildAmharicInviteSms`)
- `http.ts` (`corsHeaders`, `jsonResponse`, `errorResponse`, `handleOptions`, `readJson`)
- `errors.ts`
- `modules.ts`
- `validation.ts`

## 3. Migrations Order (`curanet-superadmin/supabase/migrations/`)

1. `20261026120000_onboarding_foundation.sql`
2. `20261226100000_setup_link_email_hardening.sql`
3. `20261226153000_payment_confirmed_setup_flow.sql`
4. `20261226180000_onboarding_role_grants.sql`
5. `20261228100000_module_catalogue_and_plans.sql`
6. `20261229090000_hospital_users_and_staff_invites.sql`
7. `20261229140000_nurse_clinical_backend.sql`
8. **SKIP** `20261229160000_rbac_v2_always_on_and_risk_logs.sql` — *untracked paused draft; do NOT run and do NOT run blind `supabase db push` while it exists*
9. `20261229170000_users_module_v2.sql`
10. `20261229180000_users_validation_and_last_login.sql`
11. `20261229190000_module2_roles_and_permissions.sql`
12. `20261229200000_module3_settings_impact.sql`
13. `20261229203000_fix_ward_beds_settings_read.sql`
14. `20261229210000_settings_global_propagation.sql`
15. `20261230040000_module4_approvals.sql`
16. `20261230050000_module5_audit_log.sql`
17. `20261230063000_security_hardening_items_1_2_3.sql`
18. `20261230073000_core_patients_appts_billing_live.sql`
19. `20261230100000_module6_patient_registration.sql`
20. `20261230120000_module6_app_account_sync.sql`
21. `20261231120000_patient_invite_email_sms.sql`
22. `20261231150000_lock_patient_medical_info.sql`
23. `20261231170000_cross_hospital_record_consent.sql`

## 4. HMS Source Map (`curanet-hms/src/`)

- `hms/` — `HmsApp.tsx` (module router, Realtime `hospital_settings`, suspension kick-out, `effectiveHospital`/`effectiveConfig`), `configEngine.ts`, `HmsPages.tsx` (live dashboard/reports + placeholders for unbuilt modules)
- `core/` — live `clinical_patients` / `clinical_appointments` / `billing_invoices` helpers (`coreApi.ts`, `coreLogic.ts`, `CoreLivePages.tsx`)
- `users/` (Mod 1), `roles/` (Mod 2), `settings/` (Mod 3), `approvals/` (Mod 4), `audit/` (Mod 5), `patients/` (Mod 6 + `RegisterPatientPage.tsx` + `PatientDetailDrawer.tsx`), `nurse/` (Starter + Pro clinical tabs & workspace)

## 5. Suggested Secrets (Names Only — Never Hardcode or Share Values)

Configure in **Supabase -> Edge Functions -> Secrets** (`flkjuhdbkcctmsajzxta`):
- **Email (Resend):** `RESEND_API_KEY`, `CURANET_FROM_EMAIL`
- **App download link:** `CURANET_APP_DOWNLOAD_URL` *(or per-hospital override in `hospital_settings.app_download_url`)*
- **Amharic SMS (optional):** `AFROMESSAGE_API_KEY` (+ `AFROMESSAGE_SENDER_NAME`, `AFROMESSAGE_IDENTIFIER_ID`) OR `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`
- **HMS link base:** `CURANET_HMS_URL`
