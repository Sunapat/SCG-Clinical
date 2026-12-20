# Verification guide

From frontend/ with Node 22 and Chrome installed, run

```sh
bash scripts/verify-portfolio.sh
```

On macOS, if Chrome is outside its default location, set CHROME_PATH to the Chrome executable. The script installs locked dependencies, checks types, runs Vitest, builds the app, runs seven regression scripts and drives a temporary browser profile. Generated files under test-artifacts/ stay local.

The GitHub Actions workflow in .github/workflows/frontend-ci.yml checks the synthetic frontend on pushes and pull requests. Both API URLs are empty. The separate application backend is outside this release.

## Compute service verification

The second workflow, .github/workflows/compute-api.yml, uses Python 3.12. It compiles the research code and runs eight [FastAPI contract tests](../ai-model/tests/test_service.py) with a stubbed stage runner. See [local setup](../ai-model/README.md). All eight passed in an isolated environment installed from requirements-api.txt.

A separate local check in Chromium loaded the actual TypeScript ComputeClient through Vite, checked FastAPI health, submitted six generated PNG files over HTTP and polled the returned job ID. The ID matched and the response reported six frames and awaiting-framing. The test replaced the processing stage with a stub. This exercise verified the browser client and HTTP exchange only. It did not exercise a full user-driven upload, run reconstruction, validate calibration or test a patient database.

## What the checks cover

- Demo account and patient lifecycle, edit history, dashboard metrics and sign-out behavior.
- Photo and side selection, clinical input validation, geometry, CSV parsing and compute-client behavior.
- Navigation between doctor and admin screens, theme and language, patient search, draft protection and desktop layout in Chromium.

Browser automation uses synthetic records and a clean profile. It does not assess clinical accuracy, inference on real images, server-side authorization, accessibility with assistive technology or usability with real participants. A build warning about a chunk over 500 kB remains. Profile loading time before optimizing the 3D bundle.

## Local release results · 20 December 2026

Linux, Node.js 22.24.0, Chromium 131.0.6778.0, synthetic demo. Checks were run locally against the release sources with dependencies installed from the lockfile. GitHub-hosted execution is pending the first push.

- TypeScript check passed.
- Vitest passed 41 tests across 9 suites.
- Vite production build passed with the size warning described above.
- All seven independent regression scripts passed.
- Browser smoke test completed with 94 successful assertions. The list below comes from the browser run.

```text
check-v14 PASS
check-v15 PASS
check-v16.1 PASS
check-v16.3 PASS
check-v16 PASS
check-v17 PASS
check-v18-m3 PASS

✓ Chromium remote debugging is available
✓ Username login does not trigger email-only browser validation
✓ Invalid field receives focus
✓ Register card has readable desktop width
✓ Authenticated mock landing renders after sign in
✓ Patients are permanently visible in the sidebar
✓ Sidebar collapse action is beside the brand, not in the toolbar
✓ Appearance control is absent from dashboard
✓ Appearance control is available only in Settings
✓ Dark mode changes actual surfaces and saves icon-only preference
✓ Light mode restores the light palette
✓ Patient table entry is prominent
✓ Doctor sees the workspace header
✓ Patient list table renders
✓ Doctor patient table preserves the five Figma columns
✓ Search field uses a clear white surface
✓ Patient table frame has defined corners
✓ Patient search input accepts a query
✓ Patient search filters the table by HN
✓ First patient history link is available
✓ Found navigation action: Return to patient history
✓ Add new leg exam action is available
✓ Leg Data Register exposes photo upload controls
✓ Patient ID and Visit Number sit above the examination panel
✓ Both left and right photo sections are visible by default
✓ Leg Data Register uses the expanded desktop width
✓ Additional photo text and action stay inside their padded container
✓ Cancelling unsaved-work confirmation preserves the draft and session
✓ Legacy history must not show a substitute procedural model
✓ Cross-patient examination must not render
✓ 3D workspace uses two columns
✓ 3D workspace devotes more than 60% width to the viewer
✓ 3D result outer frame has defined corners
✓ 3D result has a visible Back action
✓ 3D result switches to the right-leg measurements
✓ Patient information shows compact patient ID and name
✓ Apple system font has priority in the UI stack
✓ Found navigation link /home
✓ Found navigation link /patients
✓ Found navigation link /patients
✓ Found navigation action: Data Report
✓ Reports page renders content
✓ Report tables fit the expanded desktop content area
✓ Found navigation link /profile
✓ User profile page renders content
✓ Found navigation link /profile/password
✓ Change-password form renders all three password fields
✓ Found navigation link /profile
✓ Found navigation link /profile/edit
✓ User profile edit form renders
✓ Profile edit save action is visible
✓ Sign-out action is available
✓ Opening confirmation preserves the session
✓ Cancelling sign-out preserves the session and route
✓ Confirmed sign-out clears the demo session
✓ Logout returns to the public login screen
✓ Admin mock landing shows the Admin table destination
✓ Found navigation link /admin
✓ Admin Console heading renders
✓ Admin Console renders inside the authenticated shell
✓ Admin Add Member action has a dedicated row above the members table
✓ Found navigation link /admin/members/new
✓ Admin member-registration form renders
✓ Found navigation link /admin
✓ Found navigation link /home
✓ Found navigation link /patients
✓ Admin patient table preserves the six Figma columns
✓ Admin search and Register New Patient share the Figma toolbar row
✓ Admin search and registration action align on one horizontal row
✓ Found navigation action: Register patient
✓ Patient registration form renders
✓ Patient form contains the wide medical-history area
✓ Medical-history field uses expanded width
✓ Patient registration primary action is readable
✓ Found navigation link /patients
✓ Found navigation action: View patient
✓ Patient view stacks search and assigned doctor fields as in Figma
✓ Found navigation link /home
✓ Found navigation link /patients
✓ Found navigation action: Edit patient
✓ Found navigation link /home
✓ Found navigation link /admin
✓ /home has no page-level overflow at 1280px
✓ /patients has no page-level overflow at 1280px
✓ /admin has no page-level overflow at 1280px
✓ /profile has no page-level overflow at 1280px
✓ /home has no page-level overflow at 1440px
✓ /patients has no page-level overflow at 1440px
✓ /admin has no page-level overflow at 1440px
✓ /profile has no page-level overflow at 1440px
✓ /home has no page-level overflow at 1920px
✓ /patients has no page-level overflow at 1920px
✓ /admin has no page-level overflow at 1920px
✓ /profile has no page-level overflow at 1920px
```
