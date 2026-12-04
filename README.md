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

Use `python3 -m http.server 4174` from the repository root to preview raw GitHub Pages source at `http://localhost:4174/elements-and-compounds/`. The registry in `elements-and-compounds/assets/lessons.js` supplies the deck and resource paths. Keep permanent topic URLs and existing saved activity IDs when renumbering lessons. See [AGENTS.md](AGENTS.md) for detailed authoring instructions.

When shared science rendering changes, regenerate the relevant standalone simulations with `bun run generate:nucleus-toolkit` or `bun run generate:script-runs`.
