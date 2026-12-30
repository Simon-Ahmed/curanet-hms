# CuraNet Engineering Rules

Every module in `curanet-hms` must obey these standing rules:

1. **Live `hospital_settings` is the single source of truth**
   - Never hardcode hospital values (hospital name, logo, brand colour, active branches, departments, working hours, holidays, effective-dated service prices, enabled payment methods, MRN/Staff ID formats, vital alert limits, critical lab rules, or document/message templates).
   - Always read from `effectiveHospital`, `effectiveConfig`, and live `hospital_settings` / `hospital_branches` / `hospital_departments` / `service_prices` / `hospital_holidays` / `hospital_alert_limits` / `lab_critical_rules` / `hospital_templates` (with Supabase Realtime updates so open screens stay in sync automatically).
   - Keep semantic status and danger colours untouched (`#15803D` active/success, `#C2410C` warning, `#DC2626` danger/error, `#64748B` disabled) even when a hospital customizes its primary brand colour.

2. **Immutable history is always preserved**
   - Issued invoices, previously printed ID cards, signed clinical notes, verified/released lab results, and past occupancy snapshots must always keep their original values/snapshots.
   - Settings changes, edits, and Undo/Restore actions create new versioned entries with impact previews and audit history — never erase or rewrite history.

3. **Role, permission, and settings gates on every layer**
   - Every UI button, route, direct URL, database RLS/trigger, and Edge Function must enforce Module 2 granular permissions (`staff_roles` → `roles` → `role_permissions`, respecting active/non-expired temporary access and blocked rules like `audit_log.edit`) and current hospital settings.
   - Use in-app CuraNet dialogs for confirmations and unsaved-changes warnings (never `window.confirm` or `window.alert`).
