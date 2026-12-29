# Ninja Clan Intel

An independent **fan-made** Ninja Kaizen Clan War analytics dashboard, separate from the official game. No game login, credentials, automatic game actions, or commercial tracker subscription. Responsive static app for GitHub Pages.

## V1.1 (source access pending)
- Ranked clan snapshots with real capture times in Malaysia time.
- Chart of observed reputation samples, change since prior snapshot and net catch-up required per day (estimated season end).
- Clan member level/activity, weekly top-50 cross-check and personal character selection.
- End-of-season standings and roster continuity using public character IDs.
- Optional JSON import/export retained locally. Refresh checks the baseline and public GitHub archive. Direct streaming and automated collection are staged, not enabled.

Data is a **dated snapshot, not second-by-second live**. A failed refresh retains the last loaded data; the UI labels its age. Actual daily trends accumulate after subsequent observations. Historical final totals are not final-day gains. Roster overlap cannot establish human ownership or motives. S31 end time is an estimate from the official countdown; confirm against official live ranking.

Data source: [Ninja Kaizen live standings](https://ninjakaizen.com/ranking/clan/live), clan profiles, history and weekly ranking. The public live ranking page declares an SSE endpoint. A verified earlier HTTP event returned 20 clans, but a later programmatic read returned 403 and the stream lacks cross-origin permission for this GitHub Pages origin. No direct or scheduled collection is enabled until the source administrator confirms access. This project has no affiliation with or endorsement from Art2D Games. Game artwork and logo are not copied. Use only permitted public data and avoid intrusive collection.

## Data
`data/season31.json` schema v1 contains `snapshots[]` (capture time + ranked clans), `rosters` (capturedAt + members), `history` (final results), `pastRosters` (prior snapshots), and `weeklyTop50`. Append only verified observations; do not fabricate missing historical points. Character identifiers are public game identifiers; no mapping to private identity is stored.

## Prepared automatic capture

- `scripts/sync_rankings.py` validates one public stream event, refuses incomplete/inconsistent rows and possible season resets, preserves the previous capture, and maintains hourly archive points.
- `data/rankings.json` starts with a previously verified event clearly marked as a seed, not an automated sample.
- `.github/workflows/ranking-sync.yml` is manual-only and gated by `NK_PUBLIC_FEED_APPROVED`. After confirmed permission, test one run, then add the 10-minute schedule and enable the direct stream only if CORS is verified. Do not retry denied requests or change access methods to evade a block.
- No ChatGPT/AI tasks are used by the site. The stream has no season identifier, so collection stops at the estimated Season 31 cutoff.

## Run
Serve the folder with a static HTTP server (e.g. `python -m http.server 8080`) or publish via GitHub Pages. No runtime libraries or backend credentials.
