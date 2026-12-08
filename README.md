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

### Adaptive tests on Firebase Spark

The adaptive test service runs on Cloudflare Workers Free. Firebase Authentication and Firestore continue to hold accounts, classes and results. Fixed tests use Firestore directly. The Worker serves one question at a time, marks the response and checks membership. Firestore enforces the cutoff when the Worker saves an answer. A draft saved before the cutoff appears as **Saved at cutoff** in the marking view.

Set up the Worker once, between class sessions:

1. In the Firebase console for `soscarcade`, go to **Authentication → Users → Add user**. Create a dedicated email/password user with a unique generated password and copy its **User UID**. Keep the password for step 3.
2. In **Firestore Database**, select the database named in [firebase.phase2.json](firebase.phase2.json). Create the collection `adaptiveServiceAccounts` and a document whose ID is the UID from step 1. You can give it a string field such as `description: Adaptive Worker`. The document authorises that account to run adaptive tests. Remove it to revoke access.
3. In the [Cloudflare dashboard](https://dash.cloudflare.com/), create a Worker by connecting this GitHub repository. Select the Free plan, use the name `8advsc-adaptive`, and set the deploy command to `npx wrangler deploy --config worker/wrangler.toml` from the repository root. In the Worker's **Settings → Variables and Secrets**, add `ADAPTIVE_FIREBASE_EMAIL` and `ADAPTIVE_FIREBASE_PASSWORD` as secrets using the credentials from step 1. Use the HTTPS `workers.dev` URL shown for the Worker.
4. Back in the same Firestore database, create the document `adaptiveService/settings`. Give it a string field named `endpoint` with the Worker's URL followed by `/adaptive-turn`, for example `https://8advsc-adaptive.<your-subdomain>.workers.dev/adaptive-turn`.
5. Run the Firestore rules and indexes deploy command above from the updated checkout. Open an adaptive test on the GitHub Pages site with an enrolled student account and submit the first question.

The Worker accepts browser requests from the GitHub Pages origin set in [worker/wrangler.toml](worker/wrangler.toml). For a custom site domain, update that setting and redeploy the Worker. Your Firestore database must be eligible for the project's free quota. The existing Firebase Storage upload feature has its own billing requirement. To stay on Spark, use media files committed to GitHub Pages or use external media links.

For the local end-to-end check, install the emulator dependencies after the normal project install:

```sh
npm install --no-save --no-package-lock firebase-tools@15.38.1 firebase-admin@13 @firebase/rules-unit-testing@6
npm run build
npm run test:pilot-live
```

The local command starts the same Worker handler with Firebase Auth and Firestore emulators. It uses seeded accounts and does not require a Cloudflare account.
