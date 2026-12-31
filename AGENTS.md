# CuraNet Engineering Rules

Every screen, migration, RPC, and Edge Function across the CuraNet Ethiopia ecosystem (`CuraNet_Owners` / `curanet-hms` / `patient-app`, shared Supabase ref `flkjuhdbkcctmsajzxta`) must obey these standing laws and landmines. For full module contracts, the Settings Ripple Matrix, migration order, and build/deploy checklists, load the `curanet-module-engineering` skill when available.

## 1. Live `hospital_settings` is the Single Source of Truth
- Never hardcode hospital values (hospital name, logo, brand colour, active branches, departments, working hours, holidays, effective-dated service prices, enabled payment methods, MRN/Staff ID formats, vital alert limits, critical lab rules, or document/message templates).
- In `curanet-hms`, read from `effectiveHospital`, `effectiveConfig`, `liveLogoUrl`, `liveBrandColor`, `activeBranchId`, `activeRole`, and `effectivePermissions` (kept in sync via Supabase Realtime in `HmsApp.tsx`).
- On unauthenticated pages (login, patient app), use `get_public_hospital_branding` / `get_public_active_hospitals()`.
- Keep semantic & danger colours **untouched** even when a hospital customizes its primary brand colour:
  - Active / Success / Approved / Linked: `#15803D`
  - Requested / Invited / Info: `#1D4ED8`
  - Warning / Unverified / Sync pending / Duplicate: `#C2410C`
  - Danger / Rejected / Emergency / Critical / Deceased: `#DC2626`
  - Disabled / No account / Draft / Cancelled: `#64748B`
  - Default CuraNet primary action: `#582BE8` (hover `#4419C6`)

## 2. Immutable History is Always Preserved
- Never delete or overwrite clinical, financial, or governance history. Use additive statuses (`merged`, `deceased`, `deactivated`, `void`, `entered_in_error`, `revoked`, `superseded`) and correction pointers (`corrects_id`).
- Preserve original values/snapshots on issued/paid invoices (`guard_paid_invoice_immutable()`, including `hospital_name_snapshot`, `logo_url_snapshot`, and `patient_mrn` even during merges), printed ID cards, signed `nursing_notes`, verified/released lab results, `patient_merges` (`block_immutable_module6_mutation()`), `audit_events` (append-only), `consents`, `app_consents`, `role_history`, `settings_history`, `approval_actions`, and past occupancy snapshots.
- Settings changes, edits, and Undo/Restore actions create new versioned entries with impact previews and audit history.

## 3. Role, Permission, Suspension, Tenant & Consent Gates on Every Layer
Never trust a hidden button in React. Enforce gates across all three layers:
- **Database (RLS + triggers + RPCs):** `public.is_institution_member(hospital_id)` (blocks suspended/deactivated/cancelled immediately), `public.hospital_has_module(hospital_id, module_id)`, `public.has_module_action(hospital_id, module_id, action)` / `public.has_any_module_action(...)`, and `public.caller_can_view_clinical_info(hospital_id)` (strictly restricts allergies, vitals, history, notes, and `record_share_requests` to authorized clinical roles — Receptionist, Cashier, Insurance, Records Officer, Accountant, Store Keeper, HR, Platform Admin, and non-clinical Hospital Admin are blocked even on direct REST calls).
- **Edge Functions (`_shared/auth.ts`):** Every staff endpoint calls `requireUser(request)` -> `assertActiveHospitalMember(adminClient, hospitalId, user.id)` -> `userClient.rpc('user_has_granular_permission', ...)`. Suspensions/deactivations call `revokeUserSessionsNow(adminClient, userId)`.
- **Hard clinical & governance blocks:** Unlicensed roles can never receive `medical_records.diagnose` or `medical_records.prescribe`. Self-role-change and removing the last active Hospital Admin are blocked. Nurses can never diagnose, prescribe, alter doctor orders, verify lab results, approve discharge, or change bills. Self-approval is blocked (route sensitive decisions through Module 4 Approvals). Never link patient accounts by phone alone (require 12-digit Fayda FIN or verified ID). Cross-hospital record access is strictly locked unless approved and unexpired via `record_share_requests` (`source_hospital_id` stays `NULL` while pending).
- **UI & Secrets:** Render controls only when module is in plan AND enabled AND role has action; keep Realtime suspension kick-out in `HmsApp.tsx`. Never place `SUPABASE_SERVICE_ROLE_KEY`, Resend, AfroMessage/Twilio, or admin secrets in `curanet-hms` or `CuraNet_APP` — frontends use the public anon key + user JWT only.
- **No native popups:** Never use `window.confirm`, `window.alert`, `window.prompt`, or `Alert.alert`; use branded in-app dialogs/banners with inline validation, spinners on save buttons (double-click proof), and required reasons on sensitive/destructive actions.

## 4. Standing Landmines (Do Not Hit)
- **Paused draft migration:** Never run `supabase/migrations/20261229160000_rbac_v2_always_on_and_risk_logs.sql` and never run blind `supabase db push` while it exists in `supabase/migrations/`.
- **Audit actor constraint:** `audit_events.actor_type` accepts ONLY `'platform_admin' | 'institution' | 'system'` (put `'patient'` / `'nurse'` in `actorRole`). Never log plaintext passwords, tokens, reset links, API keys, activation codes, or OTPs.
- **Postgres catalog:** `information_schema.routine_columns` does not exist — use `pg_get_function_result(p.oid)` from `pg_proc` + `pg_namespace`.
- **Deno Edge Functions:** Keep all `import` statements at the top of the file and pass `signal: AbortSignal.timeout(6000)` to external HTTP calls (Resend, AfroMessage, Twilio).
- **Leave local drafts untouched** (if present in `curanet-hms`): `.gitignore`, `src/lib/onboarding/types.ts`, `src/lib/modules/roleRules.ts`, `supabase/`.
