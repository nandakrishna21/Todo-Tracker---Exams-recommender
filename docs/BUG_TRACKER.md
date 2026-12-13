# LifeOS — Bug Tracker

Severity: **S1** blocking · **S2** high · **S3** medium · **S4** low.

## Fixed

| ID | Sev | Area | Description | Resolution | Verified |
| --- | --- | --- | --- | --- | --- |
| BUG-001 | S1 | Frontend bootstrap | `index.html` referenced `src/main.tsx` but no entry point existed; app could not boot. | Added `main.tsx` (providers + router + SW registration) and a single `App.tsx` router. Removed duplicate scaffold pages that conflicted. | `npm run build`, live smoke |
| BUG-002 | S1 | Frontend routing | Auth guard used `useLocation` without importing it; routes only covered a few modules. | Rewrote `App.tsx` with `RequireAuth`, splash state, and routes for all 11 modules + exam detail. | `tsc --noEmit`, build |
| BUG-003 | S1 | `utils.ts` | Pages import `isPast`, which was not exported. | Added `isPast()` with date-only safe comparison. | typecheck, `utils.test.ts` |
| BUG-004 | S3 | `utils.ts` | `formatDate` threw `RangeError` for unparseable input via `Intl.DateTimeFormat`. | Guard invalid dates and return `—`. | `utils.test.ts` |
| BUG-005 | S2 | PWA | No manifest, service worker, or icons; `index.html` referenced missing assets (404s). | Added `manifest.webmanifest`, `sw.js`, and generated 192/512/maskable/apple icons. | live smoke (200s) |
| BUG-006 | S3 | Tooling | esbuild postinstall blocked by npm script policy, which can break Vite builds. | Approved/rebuild `esbuild`. | `npm run build` |
| BUG-007 | S4 | Build scripts | No frontend tests existed despite a test script. | Added Vitest suites for utils, API helpers, and UI primitives (20 tests). | `npm test -- --run` |

## Known limitations (documented, not defects)

| ID | Sev | Description | Mitigation |
| --- | --- | --- | --- |
| LIM-001 | S3 | Reminders are in-app/browser notifications while the PWA is open (polling every 60s). Background push is not implemented because it needs a push service and VAPID keys. | Settings explains notification behaviour; UI never promises guarantees. |
| LIM-002 | S3 | Offline queue covers queued mutations with conflict detection (`409`), but is not a full CRDT merge. | Conflicts are surfaced to the user, never silently discarded. |
| LIM-003 | S3 | AI providers depend on external keys/network; without them the deterministic assistant is used. | Documented in README and Settings; no key is required. |
| LIM-004 | S4 | Official exam dates are user-entered; LifeOS does not fetch or invent notifications. | Explicit copy in the Exams UI and docs. |

## Reporting

When filing a bug include: module, steps, expected vs actual, browser/device, and whether it reproduces after a hard refresh. Add a row above with severity and status.
