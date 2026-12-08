# Elements and Compounds

A Year 8 science unit with teacher-led slides, interactive simulations, LEARN plans and printable worksheets.

Use Node 24 and Bun 1.4.5. Run `bun install --frozen-lockfile` from a clean checkout.

| Command | Purpose |
|---|---|
| `bun run dev` | Run the Vite development server. |
| `bun run lint` | Check shared JavaScript for undefined names, lint Firestore rules and run the TypeScript compiler check. |
| `bun run build` | Check generated simulation and activity files, then build into `dist/`. |
| `bun run playwright install chromium` | Install the browser for tests. |
| `bun run test` | Test the production build and raw GitHub Pages source. Build first. |
| `bun run test:pilot-live` | Seed Auth/Firestore emulators and run rules + live session Playwright tests (requires Java 21+). |

Use `python3 -m http.server 4174` from the repository root to preview raw GitHub Pages source at `http://localhost:4174/elements-and-compounds/`. The registry in `elements-and-compounds/assets/lessons.js` supplies the deck and resource paths. Keep permanent topic URLs and existing saved activity IDs when renumbering lessons. See [AGENTS.md](AGENTS.md) for detailed authoring instructions.

When shared science rendering changes, regenerate the relevant standalone simulations with `bun run generate:nucleus-toolkit` or `bun run generate:script-runs`.

### Published corrections and teacher editing

The presenter loads `slide-editor.js` for read-only correction hydration. It uses the cached corrections and Firestore Lite without loading `teacher-editor.js` or the Firebase authentication/write adapter. Selecting Edit Text loads those teacher-only modules and waits for the initial published read before enabling edits. The browser tests use deterministic storage adapters; they do not verify live Google sign-in or deployed Firestore rules.

### Private Pilot & Live Class Formative Tests

1. Open **My classes**, sign in, and select a class workspace.
2. Under **Formative tests**, create a draft (title, duration in minutes, multiple-choice with one correct option, and short written questions with maximum marks).
3. Use **Preview student view** to verify layout, then select **Open waiting room** (students see title/duration while questions remain locked).
4. Select **Start for class** to start the single server-backed countdown across the class, monitor submissions and tab-visibility status in real time, and use **End for everyone** or let the timer expire naturally.
5. Open **Mark & release results** to review auto-marked multiple choice items, score written answers, add feedback, and release results deliberately to students.

Deploy updated security rules and indexes to Firebase before pilot rollout:

```bash
firebase deploy --project soscarcade --config firebase.phase2.json --only firestore:rules,firestore:indexes
```

Adaptive tests use the Firebase callable function `adaptiveTurn` to issue each question and score its response. Deploy between class sessions. From the repository root:

```sh
npm ci --prefix functions
firebase deploy --project soscarcade --config firebase.phase2.json --only functions:adaptiveTurn,firestore:rules
```

The function uses the same named Firestore database as the website. Publishing GitHub Pages updates the interface. Firebase must also have the function and rules before students start an adaptive test. Draft responses accepted at the deadline appear in marking as **Saved at cutoff**. Test history loads 25 entries at a time in the interface, alongside every current session.

For the local end-to-end check, install the emulator dependencies after the normal project install:

```sh
npm ci --prefix functions
npm install --no-save --no-package-lock firebase-tools@15.38.1 firebase-admin@13 @firebase/rules-unit-testing@6
npm run build
npm run test:pilot-live
```
