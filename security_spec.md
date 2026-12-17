# Phase 3 Security Specification

## 1. Core Data & Access Invariants

1. **Deny-by-Default & Email Verification**: All Firestore paths default to deny (`allow read, write: if false`). Every authenticated operation requires `request.auth != null`, `request.auth.token.email_verified == true`, and a valid string email claim.
2. **Role Separation (Admin vs Pilot Teacher vs Student)**:
   - Global public slide overrides (`/lessonOverrides`) and global slide media (`/courseMedia`) remain exclusively writable by verified owner (`jackhughes.h@gmail.com`) or `/admins/{uid}` (`isEditorAdmin`).
   - Provisioned pilot teachers (`/teachers/{uid}`) can create and manage only their own `/classes/{classId}`, `/classInvites`, `/classMemberships`, and `/classes/{classId}/assignments` (plus `/payload/content`). Teachers cannot write `/lessonOverrides`, `/courseMedia`, `/admins`, `/teachers`, or `/privateLessons`.
   - Students cannot write `/admins`, `/teachers`, `/teacherInvites`, `/classes`, `/privateLessonCatalog`, `/privateLessons`, or `/classes/{classId}/assignments`.
3. **Anti-Spoofing & Atomic Invite Claiming**:
   - Teacher invites (`/teacherInvites`) can only be created/revoked by an Admin and claimed atomically (`getAfter`/`existsAfter`) by a verified account whose lowercase email matches `invite.emailLower`.
   - Student invites (`/classInvites`) can only be viewed or claimed by the verified email matching `invite.emailLower`, atomically creating or reactivating deterministic `/classMemberships/{classId}__{studentUid}`.
4. **Cross-Class & Roster Isolation**:
   - Students can read only their own active `/classMemberships` (`status == 'active'`) and cannot list classmates or unrelated classes.
   - Removal (`status = 'removed'`) synchronously revokes access to the class, its assignments, and any private lesson payloads.
5. **Trusted Clock Availability (`request.time`)**:
   - Assignments and `/classes/{classId}/assignments/{assignmentId}/payload/content` enforce `status == 'active'` and `(releaseAt == null || releaseAt <= request.time)` at the database boundary.
   - Withdrawing an assignment (`status = 'withdrawn'`) immediately blocks future reads of `/classes/{classId}/assignments/{assignmentId}` and `/payload/content` for students.

## 2. Adversarial "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)

1. **Unauthenticated read of private catalog/lesson/payload**: `anonymous` calls `getDoc` on `/privateLessons/isotopes-practice` or `/classes/c1/assignments/u__l/payload/content`.
2. **Unverified email spoofing owner/admin**: `email_verified: false` with `email: "jackhughes.h@gmail.com"` attempts write to `/teachers/t1` or `/lessonOverrides/what-is-an-element`.
3. **Student self-escalation to Admin or Teacher**: Student attempts `setDoc` on `/admins/student1`, `/teachers/student1` without valid invite, or `/teachers/student1` claiming an invite for `other@example.test`.
4. **Student reading private master catalogue or deck**: Active student calls `getDoc` or `getDocs` on `/privateLessonCatalog` or `/privateLessons/isotopes-practice`.
5. **Forwarded invite hijack**: Student B (`student-b@example.test`) attempts to `getDoc` or claim `classInvites/c1__hashA` addressed to `student-a@example.test`.
6. **Student reading classmates or listing another class roster**: Student A queries `classMemberships` with `where('classId', '==', 'c1')` (without `where('studentUid', '==', 'studentA')`).
7. **Unrelated student reading class assignment or private payload**: Verified Student C (not a member of `c1`) calls `getDoc` on `/classes/c1/assignments/u__l` or `/payload/content`.
8. **Removed student accessing previously assigned private lesson**: Student A has `status: 'removed'` on `/classMemberships/c1__studentA` and calls `getDoc` on `/classes/c1/assignments/u__l/payload/content`.
9. **Future-scheduled assignment bypass via client query/clock**: Student A queries `assignments` with `where('releaseAt', '<=', Timestamp(2099))` or directly calls `getDoc` on `/classes/c1/assignments/u__future/payload/content` while `releaseAt > request.time`.
10. **Withdrawn assignment access**: Teacher sets `status: 'withdrawn'` on `/classes/c1/assignments/u__l`; Student A calls `getDoc` on assignment doc or `/payload/content`.
11. **Teacher cross-class tampering & global override attempt**: Teacher 2 attempts to update Teacher 1's class `c1`, invite a student into `c1`, edit `c1` assignment, or publish to `/lessonOverrides/what-is-an-element`.
12. **Shadow field & immutable identity poisoning**: User includes extra field `isAdmin: true`, attempts to alter `studentUid`/`teacherUid`/`canonicalTitle`, or sends oversized string IDs (`> 140` chars) on create/update.

## 3. Phase 4 Formative Tests Security Invariants & Adversarial Checks

1. **Draft & Waiting-Room Question Privacy**: Students can read test metadata (`title`, `durationMinutes`, `status`) ONLY once `status` leaves `'draft'`. Reading `/classes/{classId}/formativeTests/{testId}/content/questions` or writing non-empty answers in `attempts/{uid}` is DENIED while `status in ['draft', 'waiting']`.
2. **Private Answer Key Isolation & Start Freeze**: `/classes/{classId}/formativeTests/{testId}/private/answerKey` is NEVER readable or writable by students. Once `status` becomes `'live'`, teachers cannot alter `title`, `durationMinutes`, `content/questions`, or `private/answerKey`.
3. **Authoritative Server Clock & Deadline Lock**: On `'waiting'|'draft' -> 'live'`, rules require `startedAt == request.time` and freeze `durationMinutes`. Student writes to `attempts/{studentUid}` are DENIED if `request.time > startedAt + duration.value(durationMinutes, 'm')`, `status != 'live'`, or `existing().submittedAt != null`.
4. **Submission Immutability & Cross-Student Isolation**: Students cannot read or list other students' `attempts`, `marks`, or `results`, cannot revert `submitted` back to `in-progress`, and cannot decrease `tabHiddenCount`/`tabHiddenMs`.
5. **Unreleased Marks Privacy**: `/marks/{studentUid}` is Teacher/Admin-only forever. `/results/{studentUid}` is readable ONLY by matching `studentUid` and ONLY after `parent.resultsReleased == true && parent.status == 'released'`.


Adaptive banks are accessible to authorised staff and the dedicated adaptive Worker account. The Worker checks the student identity through Firebase Authentication, reads the active membership and session in a Firestore transaction, and marks responses for the issued turn. Firestore rules limit the Worker to adaptive attempt writes by active members during live sessions and check the deadline at commit time. The browser can read its own attempt. Console administrators grant or revoke the Worker account by managing its document in adaptiveServiceAccounts.

## 4. Phase 5 Spaced Practice & Unified Question Bank Invariants

1. **Teacher Review Privacy & Projection Stripping**: `/units/{unitId}/questionReviews/{itemId}` (containing private review notes, audit checkmarks, AI revision feedback, draft overrides, and written marking guides) and `/units/{unitId}/auditNotes/{noteId}` (SC-level missing-question requests) are readable and writable exclusively by verified Teachers/Admins. Student-readable `/units/{unitId}/approvedBank/{itemId}` rejects `markingGuide` and teacher audit keys and requires `itemPayload == null` whenever `status != 'approved'`.
2. **Bounded Granular Sub-Skills & Declarative Stimuli**: Rules bound adaptive banks (`<= 60` sub-skills, `<= 120` items), class practice configs (`<= 80` enabled sub-skill IDs), student spaced-repetition progress (`<= 200` card entries), question review/approved payload maps (`<= 32` keys), AI feedback tag arrays (`<= 8` enum entries), and audit notes (`<= 1200` chars) to accommodate structured visual/tabular stimuli and multi-blank clozes without allowing unbounded documents. Uploaded question images reuse existing `storage.rules` (`course-media/{unit}/question-bank/{hash}`, image MIME types only, `<= 8 MiB`).

## 5. Live Classroom Games Security Invariants

1. **Join Code Enumeration Prevention**: `/liveGameCodes/{code}` allows single-document `get` only for verified accounts and disables collection `list` (`allow list: if false`) so unrelated users cannot scrape active room codes.
2. **Class-Scoped Participation & Anti-Cheat**: Only active members of `classId` (or the owning teacher) can read `/classes/{classId}/liveGames/{gameId}` or create their own `/players/{uid}` document starting at zero score. Students can never modify `adjustmentDelta`, `shieldedUntilMs`, or other students' `players` documents, and `totalScore` is bound mathematically to `max(0, rawScore + adjustmentDelta)`.
3. **Host-Authoritative Steal & Swap Transactions**: Gold Quest steals and swaps are submitted as `status: 'pending'` documents in `/actions/{actionId}` (`actorUid == request.auth.uid`, `actorUid != targetUid`, `resolvedAmount == 0`) and resolved atomically inside a teacher host transaction updating actor/target `adjustmentDelta`, shields, cooldowns, and `recentFeed`.

## 6. CAT Markbook & Compass Reporting Invariants

1. **Strict Teacher/Admin Privacy**: `/classes/{classId}/catAssessments/{catId}` and `/classes/{classId}/catMarkbooks/{catId}` (containing question-level test marks, 5-level Compass rubric scores/overrides, private teacher notes, and draft Compass comments) are readable and writable exclusively by verified Admins or the owning Teacher (`isClassOwner(classId)`). Students receive `PERMISSION_DENIED` on all `get`, `list`, `create`, `update`, and `delete` operations.
2. **Bounded Payloads & Immutable Keys**: Rules enforce strict `hasAll`/`hasOnly` schemas, `isValidId` path checks, bounded criteria (`1..12`), bounded questions (`<= 80`), bounded student markbook maps (`<= 60`), `updatedByUid == request.auth.uid`, `updatedAt == request.time`, and immutable `catId`/`classId` on update.

