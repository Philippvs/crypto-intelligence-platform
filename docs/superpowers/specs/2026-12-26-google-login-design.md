# Google login

Status: approved 2026-12-26

**Why:** Typing email and password on every login is annoying.

**Goal:** The live login page offers only "Mit Google anmelden" and "Back home".

**Non-goals:** Restricting access to specific accounts (recommended follow-up: any Google account can read shared data); redesigning the page.

## Approaches

1. **Popup, Google only (picked):** no extra hosting setup, simplest page.
2. Redirect: needs extra auth-domain setup because some browsers block it otherwise.
3. Google and password side by side: clutters the page for no benefit.

## Behavior

- Live: button opens the Google popup; success continues as before. Closing the popup is not an error and allows a retry. A blocked popup shows a clear message; other errors are shown.
- Emulators: the prefilled demo email/password form stays, because seed data and E2E tests rely on it.
- The existing account uses the same Gmail address, so Firebase is expected to keep its UID and data. The old password stops working after the first Google login.

## Rollout

Google is enabled in the Firebase Console by the project owner (keeps the support email out of the repo) before pushing to main, since a push deploys hosting.
