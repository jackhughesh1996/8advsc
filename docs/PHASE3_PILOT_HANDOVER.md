# Phase 3 Private Class Pilot — Operations & Handover Guide

## 1. Role Hierarchy & First-Admin Bootstrap

- **Verified Owner (`jackhughes.h@gmail.com`)**: Automatically retains full Admin permissions across global public slide overrides (`/lessonOverrides`), global slide media (`/courseMedia`, Storage `/course-media`), teacher provisioning (`/teachers`, `/teacherInvites`), private lesson publishing (`/privateLessonCatalog`, `/privateLessons`), and all class management tools.
- **Additional Admins (`/admins/{uid}`)**: Created via the Firebase Console (or authenticated Firebase Admin CLI) on database `ai-studio-elementsandcompo-2127b7e1-3959-4d9a-8010-1a4a876e5e8c`. Client browsers cannot create or delete `/admins` documents.
- **Pilot Teachers (`/teachers/{uid}`)**:
  - **Grant via Verified Email Invite**: In **My classes → Admin Access & Private Lessons**, enter the teacher's verified email and display name. When that teacher signs into **My classes** with their matching verified email, a **Claim teacher access** prompt appears and atomically activates `/teachers/{uid}`.
  - **Grant Directly by UID**: Enter the teacher's Firebase UID, verified email, and display name to activate `/teachers/{uid}` immediately.
  - **Revoke**: Click **Revoke access** in the Admin panel (deletes `/teachers/{uid}` and marks pending invites `revoked`), immediately terminating class-management and private-lesson privileges in Firestore rules.
  - **Boundary**: Teachers can manage only classes where `teacherUid == request.auth.uid`. Teachers **cannot** edit public Compass slide overrides (`/lessonOverrides`) or global media (`/courseMedia`) unless also listed in `/admins`.

## 2. Authentication Providers

- **Google Sign-In**: Enabled out of the box via `GoogleAuthProvider`.
- **Email & Password**: Ensure **Email/Password** is enabled under **Authentication → Sign-in method** in the Firebase Console before inviting non-Google pilot accounts. All Firestore rules enforce `request.auth.token.email_verified == true` so forwarded invitations cannot be claimed by unverified or mismatched accounts.

## 3. Private Lesson Storage & Withdrawal Semantics

- **Zero Public Build Exposure**: Private lesson source definitions are never listed in `assets/course.js`, `elements-and-compounds/assets/lessons.js`, or Vite's `dist/` build output. Admins publish structured JSON payloads directly to `/privateLessonCatalog` and `/privateLessons` (or seed the local emulator via `scripts/seed-pilot.mjs`).
- **Time-Gated Delivery (`Australia/Melbourne`)**: Teachers choose release schedules in `Australia/Melbourne` (`AEST`/`AEDT`), persisted as UTC Firestore timestamps. Availability is enforced at read time in `firestore.rules` via `request.time`.
- **Withdrawing Resources**:
  - **Withdrawing a course lesson**: Removes it from the student's dashboard and blocks future openings through the assignment link. The browser checks sign-in and assignment access on the existing static deck and worksheet pages. GitHub Pages still serves the underlying static files, so keep confidential materials and assessments in the protected Firestore delivery path.
  - **Withdrawing a Private Class Lesson**: Sets `status = 'withdrawn'`, causing Firestore rules to reject all subsequent reads of both the assignment record and `/payload/content` for students in that class (including direct bookmarks to `class-lesson.html`). No permanent public download URLs or localStorage lesson-body caches are created.

## 4. Verification Commands

- Lint & Rules Static Security Audit: `bun run lint`
- Production Build: `bun run build`
- Browser End-to-End Suite (both `dist/` and raw GitHub Pages source): `bun run test`
- Local Firestore Rules Suite (requires Java 21 + `firebase emulators:exec`):
  ```bash
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/check-firestore-rules.mjs
  ```

## 5. Run the real local pilot

After the frozen install and build, install the Firebase CLI and Admin SDK in a temporary tooling folder. Copy the seeder there so its SDK dependency stays out of the site build.

```bash
pilot_tools="$(mktemp -d)"
npm install --prefix "$pilot_tools" --no-package-lock firebase-tools@15.38.1 firebase-admin
cp scripts/seed-pilot.mjs scripts/pilot-seed-data.mjs "$pilot_tools/"
printf '%s\n' "$pilot_tools"
"$pilot_tools/node_modules/.bin/firebase" emulators:start --project demo-elements-compounds --config firebase.pilot.json --only auth,firestore
```

In a separate terminal, substitute the printed temporary folder path and seed the running emulators.

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node /path/to/tooling/seed-pilot.mjs
python3 -m http.server 4175 --bind 127.0.0.1 --directory dist
```

Open `http://127.0.0.1:4175/my-classes.html`. Sign in by email with `admin@pilot.test`, `teacher1@pilot.test`, `teacher2@pilot.test`, `student-a@pilot.test` or `student-b@pilot.test`. The emulator-only password is `Pilot-only-2026`. 8A starts with a released private assignment, and 8B starts with the same lesson scheduled for next week. This exact loopback origin selects the demo-only Auth and Firestore emulators.

To run the real browser smoke test with the emulators seeded and the preview running, run `RUN_PILOT_EMULATOR=1 npm test -- tests/pilot-emulator.spec.js`. The test enrols Student B in 8A. Reseed against a fresh emulator for a repeat run. The emulator smoke test also registers a new email/password student, verifies their address using the local Auth emulator, and accepts a teacher invitation. It uses a fictitious address and does not send email. The normal browser suite also exercises the longer workflow using a test adapter.

For a live pilot, deploy the updated rules and scheduled-assignment index to the named database using `firebase deploy --project soscarcade --config firebase.phase2.json --only firestore:rules,firestore:indexes`. Wait for the index to finish building and verify the scheduled assignment query on the deployed database with test accounts. Private diagrams in the pilot are stored inside the same protected lesson document.


## Classroom entry

The site root opens sign-in and account creation. Verified users land on My classes. Teachers can open the course catalogue from that page. Students should accept a pending invitation under My classes, then open a slideshow or its available worksheet from their assigned work. Use Refresh classes to pick up a new invitation without signing out. If an account is already marked verified but invitations fail, sign out and back in to mint a fresh Firebase token.
