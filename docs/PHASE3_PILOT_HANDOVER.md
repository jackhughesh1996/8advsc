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
  - **Withdrawing a Public Course Lesson**: Removes it from that class's student assignment list. Its public course/Compass URL remains publicly accessible.
  - **Withdrawing a Private Class Lesson**: Sets `status = 'withdrawn'`, causing Firestore rules to reject all subsequent reads of both the assignment record and `/payload/content` for students in that class (including direct bookmarks to `class-lesson.html`). No permanent public download URLs or localStorage lesson-body caches are created.

## 4. Verification Commands

- Lint & Rules Static Security Audit: `bun run lint`
- Production Build: `bun run build`
- Browser End-to-End Suite (both `dist/` and raw GitHub Pages source): `bun run test`
- Local Firestore Rules Suite (requires Java 21 + `firebase emulators:exec`):
  ```bash
  FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 node scripts/check-firestore-rules.mjs
  ```
