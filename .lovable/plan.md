# Security findings review: both already resolved

I checked the live database policies for the two selected findings. Neither issue exists in the current configuration, so no code or database changes are needed.

## What I verified

**Costume photos (`disfraz_fotos`)**
- There is no policy granting anonymous access. The only read policy is `auth_select_disfraz_fotos`, limited to signed-in users.
- Create, edit, and delete are restricted to admins or users with inventory write permission.

**Rentals (`alquileres`)**
- The read policy `alquileres_select_staff` is not open to all signed-in users. It requires admin role, or read/write permission on rentals, reception, transfers, or inventory.
- This matches the realtime scoping the scanner expected, so the mismatch it describes no longer applies.

The scanner descriptions reference older policy names (`public_select_disfraz_fotos`, `auth_select_alquileres`) that no longer exist in the database.

## Proposed action

1. Mark both findings as fixed in the security tracker, with an explanation of the verified policy state.
2. Update the security memory so future scans do not re-raise these two items based on stale policy names.

No migration and no application code changes.
