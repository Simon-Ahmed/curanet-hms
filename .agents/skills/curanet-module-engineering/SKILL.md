---
name: curanet-module-engineering
description: >-
  Guides building, extending, integrating, testing, and deploying modules across
  the CuraNet Ethiopia ecosystem (curanet-hms, CuraNet_Owners, and patient-app)
  backed by Supabase project flkjuhdbkcctmsajzxta. Use whenever adding a new HMS
  module, migrating a localStorage page to Supabase, writing SQL migrations,
  Deno Edge Functions, RLS/audit/approval integrations, or deploying via Vercel
  or Supabase CLI on Windows.
---

# CuraNet Module Engineering Runbook

CuraNet is not a collection of isolated pages: every module reads live rules from Settings, checks entitlements & actions from Roles & Plans, routes sensitive decisions through Approvals, writes permanent entries to Audit Log, shares patients safely across Registration/Nursing/Appointments/Billing, and strictly isolates hospital tenants and patient-consented external records.

Before designing or editing code, read the relevant reference:
- [Ecosystem Topology, Ripple Matrix & Module Contracts](./references/ecosystem-and-modules.md)
- [Edge Functions, Shared Helpers, Migrations Order & Source Map](./references/reference-catalog.md)

## Step-by-Step Checklist for Building Any New Module

1. **Reuse existing tables first**
   - Check `supabase/migrations/` in `CuraNet_Owners` before creating new tables.
   - Every hospital-scoped table requires `hospital_id uuid not null references public.hospitals(id)`, `branch_id` / `branch_code`, and `created_at` / `updated_at`.

2. **Write an additive migration (never `DROP TABLE` or delete clinical/financial rows)**
   - Seed granular permissions into `public.permissions` (`<mod>.view`, `.create`, `.edit`, `.approve`, `.export`, with `is_sensitive` flagged).
   - Enable RLS using `public.has_module_action(hospital_id, '<mod>', '<action>')` and `public.caller_can_view_clinical_info(hospital_id)` for clinical reads.
   - Add immutability triggers for released results, issued receipts/invoices, and signed records.
   - Add relevant tables to the `supabase_realtime` publication.
   - Skip paused draft `20261229160000_rbac_v2_always_on_and_risk_logs.sql`; never run blind `supabase db push` while it exists.

3. **Create or extend a Deno Edge Function (`<mod>-admin` or existing function)**
   - Keep all `import` statements at the top of the file.
   - Authenticate via `_shared/auth.ts`: `requireUser(request)` -> `assertActiveHospitalMember(adminClient, hospitalId, user.id)` -> `userClient.rpc('user_has_granular_permission', ...)`.
   - Read live `hospital_settings`, `get_effective_service_price(hospital_id, service_code, service_date)`, `lab_critical_rules`, vital limits, and `payment_methods` — zero hardcoded values.
   - Route sensitive decisions (refunds, discounts, waivers, stock adjustments, purchases, leave, official detail changes) through Module 4 (`approvals-admin` / `approval_requests`). Lab verification stays in Lab; emergency care never waits.
   - Log every mutation, sensitive view, print, and export via `_shared/audit.ts` (`recordAudit`, `extractRequestMeta`, `scrubSecrets`). Use valid `actorType`: `'platform_admin' | 'institution' | 'system'` only (put `'patient'` / `'nurse'` in `actorRole`). Never log plaintext OTPs or activation codes.
   - Add `client_request_id` idempotency on retryable creates.
   - Pass `signal: AbortSignal.timeout(6000)` on external HTTP fetches (Resend, AfroMessage, Twilio).

4. **Build the HMS React UI (`src/<mod>/`)**
   - Accept `HmsPageProps` (`hospital` / `effectiveHospital`, `config` / `effectiveConfig`, `liveLogoUrl`, `liveBrandColor`, `activeBranchId`, `activeRole`, `effectivePermissions`).
   - Wire into `src/hms/HmsApp.tsx` switch case.
   - Zero `window.confirm` / `window.alert` / `window.prompt` (or `Alert.alert` in RN) — use in-app modals/banners, inline validation, spinners on save buttons (double-click proof), and required reasons on destructive/sensitive actions.
   - Preserve exact semantic colours (`#15803D`, `#1D4ED8`, `#C2410C`, `#DC2626`, `#64748B`).
   - If linked to a patient, reuse `clinical_patients.id` and show name, MRN, age, sex, and allergies at the top (clinical roles only).
   - For records from another hospital, route through `record_share_requests` patient consent — never bypass `hospital_id` isolation.

5. **Verify before deploying**
   - Run pure unit tests (`src/<mod>/<mod>.test.ts`) with:
     `node --experimental-strip-types <test-file>`
   - Popup scan in PowerShell:
     `Select-String -Path (Get-ChildItem src -Recurse -Include *.ts,*.tsx).FullName -Pattern "window\.(confirm|alert|prompt)"`
   - In `CuraNet_Owners`, add a rolled-back SQL verification suite (`supabase/tests/verify_<mod>.sql`) wrapped in:
     `do $$ begin ... raise exception using errcode='P0999'; exception when sqlstate 'P0999' then ... end $$;`
     Testing: Hospital B vs Hospital A RLS isolation, unauthorized-role direct-request denial, suspended-user denial, immutability triggers, and settings propagation.
   - Build checks:
     - `curanet-hms`: `npm run build` (`tsc -b && vite build`)
     - `CuraNet_APP`: `npx tsc --noEmit`

6. **Deploy & report honestly**
   - Use `;` instead of `&&` in Windows PowerShell 5.1.
   - **Vercel (`curanet-hms`):**
     `$env:NODE_OPTIONS="--dns-result-order=ipv4first"; vercel --prod --yes --archive=tgz --scope simon-ahmeds-projects`
   - **Supabase CLI (avoid interactive `supabase login` hang in Windows PowerShell):**
     Set `$env:SUPABASE_ACCESS_TOKEN` externally (never hardcode or commit), then:
     `npx -y supabase@latest functions deploy <fn-name> --remote=flkjuhdbkcctmsajzxta --no-verify-jwt --yes`
   - Commit and push each repo separately (`CuraNet_Owners`, `curanet-hms`, `patient-app`).
   - Report exact SQL migration + `functions deploy` commands and clearly separate what was verified locally vs. what still needs live Supabase/device/SMS testing.
