# Ninja Clan Intel

An independent **fan-made** Ninja Kaizen Clan War analytics dashboard, separate from the official game. No game login, credentials, automatic game actions, or commercial tracker subscription. Responsive static app for GitHub Pages.

## V1
- Ranked clan snapshots with real capture times in Malaysia time.
- Chart of observed reputation samples, change since prior snapshot and net catch-up required per day (estimated season end).
- Clan member level/activity, weekly top-50 cross-check and personal character selection.
- End-of-season standings and roster continuity using public character IDs.
- Optional JSON import/export retained locally. Refresh checks the published file only, not the game server.

Data is a **dated snapshot, not second-by-second live**. A failed refresh retains the last loaded data; the UI labels its age. Actual daily trends accumulate after subsequent observations. Historical final totals are not final-day gains. Roster overlap cannot establish human ownership or motives. S31 end time is an estimate from the official countdown; confirm against official live ranking.

Data source: [Ninja Kaizen live standings](https://ninjakaizen.com/ranking/clan/live), clan profiles, history and weekly ranking. No official public API has been verified. This project has no affiliation with or endorsement from Art2D Games. Game artwork and logo are not copied. Use only permitted public data and avoid intrusive collection.

## Data
`data/season31.json` schema v1 contains `snapshots[]` (capture time + ranked clans), `rosters` (capturedAt + members), `history` (final results), `pastRosters` (prior snapshots), and `weeklyTop50`. Append only verified observations; do not fabricate missing historical points. Character identifiers are public game identifiers; no mapping to private identity is stored.

## Run
Serve the folder with a static HTTP server (e.g. `python -m http.server 8080`) or publish via GitHub Pages. No runtime libraries or backend credentials.
