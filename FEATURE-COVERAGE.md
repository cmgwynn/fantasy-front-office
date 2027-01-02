# Feature coverage and rollout

## Published site

The primary public app is <https://fantasyfo.com/>. The previous
<https://fantasy-front-office.pages.dev/> address remains available.
Cloudflare Pages publishes the root of the `main` branch in
`cmgwynn/fantasy-front-office`. Changes must be committed and pushed to that
repository, then the Pages deployment must complete.

Deploy the HTML, CSS, all JavaScript entry points, documentation, and tests
together so script dependencies are not omitted. Run `npm test` and the browser
regression suite before publishing. Verify the public app after deployment.
HTML assets and the regression iframe use a shared release query version.
Bump those versions together whenever publishing changed assets to avoid a new
HTML page reusing older cached scripts or styles.
Update `release.json` to the same version. Open tabs check it without caching
and offer a user-controlled reload; they never interrupt a plan with an automatic reload.
Fresh visits start on Connect leagues unless a previous league workspace resumes.
The menu has eight entries, with My Roster first. My Roster, Moves, Players and
League hold several views, opened from the switch at the top of the page. Labels describe the job each view performs; in-view notes explain
where outputs are estimates, local plans, or dependent on provider data.
Loading a provider league is separate from loading the UI; a provider
authorization failure does not mean the release is missing. Connect or import
a league to use roster-based features.

## Current release

### Sleeper only

Only Sleeper leagues can be connected for now. `providers.js` holds the switch.
ESPN and Yahoo code, fixtures and notes below are kept but do not run for visitors.
Saved ESPN/Yahoo connections and workspaces stay in the browser, are labelled
paused, and are not loaded. Old `?provider=espn` links open the site with a notice.
To bring one back: add it to `enabled` in `providers.js`, then restore the public
copy and `espn-fantasy-football-tools.html` from the commit that added this section.
NFL scores and player photos still come from ESPN's public feeds.

### Draft report card

`draft-report.js` grades every pick in the league's largest finished draft of the
season (`?tool=draftreport`, second view of Season Wrapped). A pick is worth its
player's season points above the best player left at that position once every team
has filled its lineup, and is graded against the average return for that spot in
the same draft. Auctions use price order; keepers are not graded. Sleeper stats
are scored with the league's rules; ESPN supplies its own league-scored totals.
ESPN is covered by made-up data only, not a real league. Yahoo files have no draft.

### Season Wrapped

`season-wrapped.js` builds one team's season story and the league awards from the
same verified regular-season results as Records & Rivalries (`?tool=wrapped`).
Sleeper adds player, bench, pickup and roster-move facts from weekly lineups and
transactions, plus the champion once `winners_bracket` records a final winner.
ESPN and Yahoo files with completedMatchups get only the score-based facts.
Bench points are a hindsight comparison against everyone on the roster that week,
including IR and taxi players, using each player's primary position. If any week
of transactions fails to load, move-based awards are withheld rather than undercounted.
Before March, the default season is the previous calendar year, so a first
connection in January loads the season still being played.

Gameday's View matchup rosters and team-name buttons open a versus starter comparison. Both teams remain
side by side on mobile, with rows paired by roster slot and repeated-slot
occurrence, not player rank or projection. Unmatched starters and absent
opponents are explicit; bench rosters are not supplied by this view. Live
refresh preserves the dialog and keyed player rows.

### Connection safety, focused onboarding and scoring

- Provider selection edits a connection draft, not the active workspace. A sync
  transaction retains league/team/week, rosters and local planning controls until
  loading succeeds. Failed attempts roll back in-memory state and do not replace
  the durable reload snapshot. Saved sources are added only after success.
- All disconnected tool links, including Gameday, open the same setup form and
  retain their destination. Successful connections show the selected team and a
  Review lineup action. Connect leagues remains the final navigation item.
- Mobile header utilities use a keyboard-accessible More disclosure. Shorter
  setup copy reduces scrolling without hiding required agreement disclosures.
- Connection management lists accounts and the leagues loaded under each, with
  last-connected times, visibility controls, opening a league and confirmed
  removal. Refresh league details fetches current source results; Gameday links
  back to this single management surface. Removal does not delete provider
  rosters, the active workspace or local plans.
- Provider labels distinguish Sleeper usernames, ESPN public leagues and Yahoo
  manual imports. Yahoo CSV and JSON examples include editable fields; imported
  point totals must already reflect the league scoring. Re-imports update the
  snapshot, not an automatic Yahoo login or live feed.
- Public guides match navigation and disclose provider/access limits. The
  product illustration is labeled illustrative, not an actual live result or
  an interactive demo. The public demo option remains removed.
- Trade package totals say Model trade value, not fantasy points.
- Trade Finder groups the target search with its roster list and offers local
  team selection plus personal-lineup or balanced-team ranking. Automatic
  packages can include multiple owned players on either side and always include
  the target; there is no fixed player-count ceiling. A bounded, value-band and
  package-size shortlist keeps the search practical, rather than exhaustively
  evaluating every roster subset. Results show full sending/receiving player
  cards, model values, both teams' estimated ROS and selected-week impacts, and
  distinct package shapes. Rankings do not predict acceptance or guarantee a
  win-win. All comparisons require an 85% model-value match or better and use the
  Builder's shared rounded consolidation discount (6% per extra asset, capped
  at 18%). Owned reserve/taxi players can be offered; inactive players remain
  excluded from current lineup calculations.
  Missing scoring inputs withhold lineup-impact estimates and needs-based
  recommendations, not targeted model-value comparisons. Empty selections and
  no qualifying packages show an explanation. Unrelated Finder filters retain
  generated offers; roster changes require fresh generation, and Builder review
  rechecks the sending team, target owner and package.
- Trade Database separates Generated Trade Ideas (the default) from Completed
  League Trades. Ideas use only current league-owned assets, allow same-position
  swaps, and are generated locally even when history/scoring feeds are missing.
  History uses Sleeper's last eight transaction weeks, records the actual
  sending managers rather than inferring them from current ownership, and
  reports partial failures. ESPN/Yahoo history is explicitly unavailable.
  Multi-team trades are excluded rather than misassigned to the first two
  managers; mixed player/pick trades label omitted pick legs.
  Historical player-only trades are read-only; shown values are current model
  estimates, not trade-time values. Search filters the adjacent results table;
  team, position, goal and source controls all live in that same view.
- Balanced generated ideas require at least one meaningful ROS starter gain
  (>0.05 points/game) and neither team losing more than 0.05. Personal ideas
  require a gain for the selected team; partner losses are explicit. Targeted
  Finder comparisons can still show neutral/loss-making packages, labeled as
  value/depth tradeoffs rather than upgrades. Missing scoring permits value-only
  comparisons, never a claimed verified benefit.
- All trade surfaces show active/bench capacity and extra-player warnings when
  roster slots are supplied, plus lost starter coverage and IR/taxi eligibility
  notices. Capacity estimates assume incoming players need ordinary roster spots;
  gains precede any required drops, so verify destination eligibility and provider
  processing rules. Picks do not consume player spots. Needs-based estimates now
  exclude IR/taxi assets consistently with Builder and target estimates.
  Inferred partner archetypes are not actual preferences; redraft teams are not
  assumed to accept losses in exchange for youth. Balanced needs ideas cannot
  hide a ROS loss behind an archetype or favorable playoff schedule.
- Builder validates current ownership before scoring and retains model-value
  analysis when lineup projections are unavailable. Trade analysis never changes
  the separate matchup simulator's output.
  Needs grades use actual eligible starter positions and competition ranks
  (equal unit scores tie), not roster order. Grades describe relative unit
  strength, not proof that a player is expendable or that an upgrade exists.
  Opening Trade Database reports an explicit generating status and yields before computing
  the shortlist. Package totals are reused across candidate pairs instead of
  recomputed for every match. Generation remains bounded and synchronous after
  that yield; it is not an exhaustive solver or a background worker.

### Shared custom-scoring coverage

`scoring.js` applies supported Sleeper coefficients and ESPN native scoring
items, including nonstandard receptions, primary-position overrides, position
premiums, kicking/defense/IDP counters and explicit bonus counters. Negative
totals and supplied zeroes are preserved. ESPN settings retain all scoring
items rather than reducing a league to reception scoring. Weekly projections,
season PPG, schedule estimates, portfolio PPG and Gameday share this scorer.
Available ESPN league-applied projections and season averages are retained
with their league/week context; they are not rescored as standard PPR.

Supporting a rule does not create missing input data. Unknown rules and
missing applicable counters are reported, not silently treated as zero.
Sleeper projections are undocumented, so each row must prove that its omitted
stats mean zero: the supplied counters have to rebuild that row's own standard
totals. Proven rows are scored under the league's rules. Bonuses Sleeper does not
project count as zero there and are named in the scoring notice. Rows that do not
rebuild stay withheld. A player Sleeper gives no projection counts as zero, is
named in the same notice, and no longer pauses advice for the rest of the roster. Older snapshots that retained
only a reception preset can still use the exactly matching supplied point bucket.

The expandable scoring/source notice exposes the rules and incomplete coverage.
Optimizer, Inbox advice, start/sit, trade verdicts, team grades, waiver candidates
and matchup estimates withhold affected projection-based advice. Gameday shows
provider actual points and players remaining. For Sleeper only, incomplete
league-scored projections use an available reception-preset baseline, labeled
as an estimate on players, team totals, and FFO win probability. Standard and
half-PPR leagues use their matching bucket; other reception settings use PPR.
Custom-scoring differences are not included in this fallback. Exact league-scored
projections take priority, and missing baseline totals remain unavailable.
Live finals combine actual league points with projected remaining points as game
time changes on the existing one-minute refresh; completed games use actuals only.
This Gameday fallback does not enable strict custom-scored advice elsewhere.
Gameday continues refreshing while its tab is active even between games, so NFL
week/season rollovers and failed requests are retried. Manual Refresh also clears
the cached NFL state. ESPN uses its explicit week-to-matchup mapping when supplied,
including multiweek playoff periods, rather than a potentially lagging current period.
Scoreboard outages or malformed responses keep the last successful snapshot with
a visible stale-score warning and its original timestamp; first-load failures show
an error instead of an endless skeleton. Provider-specific league failures remain
visible on their cards without replacing other providers' successful results.
Unsupported cross-league estimates show
unavailable; claim suggestions rescore candidates for the target league instead
of reusing active-league points. Model trade values remain relative indices.
Gameday matchup cards retain compact estimate labels without expandable explanation
rows. Lineup comparisons expose expandable, per-team projection diagnostics naming
unfinished starters with missing scoring inputs or unsupported rules.
Weekly feed failures and absent ESPN league-scored
projections are identified separately. One incomplete side blocks matchup win
probability, but does not hide the other side's available projected final.
Yahoo totals remain user-imported, already-scored snapshots, not independently
verified custom-scoring calculations.

Lineup Optimizer keeps supplied Sleeper preset projections visible when full
custom-league scoring inputs are unavailable. These display PPR/half-PPR/standard
estimate labels, not verified league projections; actual-minus-estimate differences
use that labeled baseline. Missing preset totals remain unavailable. This display
fallback does not enable custom-scored recommendations or change model inputs.
Individual completed games say Final even during the current NFL week; lineup
totals stay provisional until all starters have finished. Compact desktop rows
keep projection, actual and difference on one line; narrow layouts wrap only the
difference. Review-only mode hides the unavailable best-lineup card.

### Usage-event interpretation

Connection starts and outcomes, tool opens and recommendation reviews count
repeated actions rather than one action per provider/tool per page. Visits and
the first recommendation review are once per page; return_week is a browser-local
signal that the last enrolled reporting week changed, not a user-retention cohort.
Only fixed event/provider/tool names are sent, with no attempt/user IDs or URLs.
Before-and-after event counts across this release are not directly comparable.

Connected events begin only after agreement and confirmed eligibility. They
cannot measure everyone who abandoned setup. Use separate page-visit analytics
for broad acquisition signals, not an exact join to connected events. Connection
outcome/start ratios describe received action counts, not unique visitors or an
exact attributable funnel; blocked requests, closing a tab and automatic
workspace refreshes affect those counts. The first recommendation review is an
activation proxy per page, not proof someone followed the advice. No claim,
lineup or trade submission is inferred from a local review or plan.

### Trust, onboarding and freshness

- Optimizer totals, suggested swaps and unchanged starters show actual points
  and actual-minus-projected differences. Current-week results are labeled
  "so far"; future/missing scores stay unavailable. Partial lineup totals show
  score coverage and withhold the full-lineup difference until coverage is complete.
  The projected-best lineup is not presented as a hindsight actual-score optimum.

- The welcome screen and connection form render without waiting for player,
  schedule or statistics downloads. Sleeper/ESPN connections initialize that
  data on demand and share a pending initialization request.
- The welcome screen explains read-only league connections. Public demo
  buttons and invitations are removed; fictional fixtures remain for testing
  and compatibility with previously saved sample workspaces.
- Playoff push labels are standings signals, not mathematical clinches,
  elimination or must-win claims. Handcuffs require known, lower depth-chart
  placement and are candidates rather than guaranteed replacements.
- Cross-league waiver cards say potential upgrade, disclose shared scoring
  and lineup limitations, and refuse mismatched season/week comparisons.
- Inbox availability problems sort ahead of projection gains. Reasons, league,
  week, dismiss and one-hour snooze are visible; expired snoozes reopen while
  the page is visible. Historical helpfulness is not a calibrated probability.
- Roster age and selected-week warnings update while the page is open.
  The all-leagues Inbox identifies restored, aging and failed-refresh data.

### Required measurement for the connected US beta

The connection form explicitly labels the agreement "Required to sync a league."
Sync, real Yahoo imports and saved-workspace Continue stay disabled
until an eligible user accepts. Checking the unchecked box saves agreement
immediately and enables the relevant controls; unchecking disables them again.
Checkbox DOM nodes are retained across status updates to preserve focus.
Public information pages remain available without this agreement.

### Main-area league connections

New visitors start on **Connect leagues**, a dedicated desktop/mobile navigation
tab at the bottom of both desktop and mobile navigation lists. One main-area
form handles Sleeper usernames, ESPN league IDs and Yahoo files, with the required
agreement before Sync. Inbox welcome and Gameday Add links route here rather than
duplicating forms. Adding accounts retains saved Gameday sources on the device;
the page lists saved connections and links to the combined Gameday view.
Successful connections open Inbox (or the requested deep-linked tool); failed
attempts stay on setup with an explicit result. Saved workspaces still restore
their selected tool. `?tool=connect` opens setup directly.

Connection attempts retain the compact header geometry while loading.
A bounded loading state hides intermediate tool renders until the attempt ends;
both success and failure release it in `finally`. Explicit syncing no longer
changes header layout. Neither initial nor returning visitors have a header
connection form or dropdown. Connect leagues remains accessible after withdrawal
so users can review/reaccept the agreement without exposing connected tools.

### Gameday lineup comparison

Both team names on every available Gameday matchup are native buttons opening
a comparison dialog. It shows both starting lineups, actual scores, projected
finals and live/yet-to-play/finished counts. Known inactive starters, byes, empty
slots and unknown game statuses are separated rather than counted as players
still to play. Counts describe NFL game status, not guaranteed participation.
Imported Yahoo matchups are labeled as snapshots; absent opponents and empty
provider lineups have explicit messages. The selected team receives focus and
appears first on phones. Escape or Close returns to Gameday, and open comparisons
update in place on the existing Gameday refresh without extra provider requests.

### Measurement details

This is separate from Cloudflare Web Analytics. The main-area connection form
discloses measurement with an inline checkbox.
Connected use is a US-only beta requiring an unchecked, explicit
measurement agreement. The availability endpoint uses Cloudflare's request
country (not client locale) to return `X-FFO-Connected-Beta: eligible` only
for US requests with a configured binding. Country is
not stored in events. Non-US/unknown locations and unavailable checks pause
connected access and offer a retry. Responses are never cached.

Browsers that send GPC/DNT connect after confirming 18+ only (stored under
`age-confirmed:v1`, separate from measurement agreement). They send no events,
and the endpoint rejects any that arrive. If storage is blocked, acceptance
and connected leagues last for the current visit.

A separate `usage-beta-agreement:v1` local key prevents a previous optional
measurement setting from being treated as beta agreement. Agreement is saved
before a connection starts, allowing subsequent failure events to be counted.
Sleeper/ESPN sync, Yahoo real imports, tracked-league switching, saved
workspace restoration and Gameday loading check access, including automatic
and deep-link entry points. Demo and public information pages remain available.
Withdrawal immediately pauses connected views/refreshes and stops events,
without deleting local plans. A snapshot of an already-loaded league is
requested before pausing; existing persistence errors remain visible.
The footer retains agreement withdrawal and re-enrollment controls.

This beta condition is a product choice, not legal certification or a claim
that analytics are technically necessary. Reassess requirements if audience,
collection or practices change. Frontend gates are not authentication or
guaranteed event delivery: browser tools can block or modify requests.
The public event endpoint rejects non-US/unknown countries and privacy signals.
The preference dialog separates shared/private information and uses a labeled
consent card, padded actions and scrolling at small viewport heights.
Fixed events measure visits, demo starts,
connection starts/successes/failures, tool opens, recommendation reviews and
returns in a later seven-day reporting bucket. A given event/provider/tool
combination is counted at most once per page load. These are approximate
event counts for participating users, not unique visitors or an attributable
cohort funnel. Public submissions can be spoofed; do not use them for billing.

The endpoint accepts only fixed event/provider/tool enums, caps bodies at
512 bytes, rejects extra fields and cross-origin browser submissions, and
writes no account IDs, roster information, URL parameters, user agents or IPs
to the dataset. Normal Cloudflare network/security processing still applies.
Keep Cloudflare security protections enabled and monitor function usage.

One operator setup step is required:

1. Cloudflare **Workers & Pages → fantasy-front-office → Settings → Bindings**.
2. **Add → Analytics engine**. Variable name: `FFO_USAGE`.
3. Dataset: `ffo_usage`. Save and redeploy for the binding to take effect.
   If Cloudflare reports Analytics Engine is not enabled, open its account
   dashboard to provision access before retrying. Dataset creation alone
   is not verification; the production endpoint and an event write are.
4. `GET /api/usage` must return 200. Until configured it returns 503 explicitly,
   and new users cannot enable measurement in the preference dialog.
5. Test using Usage privacy, then connect a test league. Turn it off again
   to verify that subsequent actions send no events.

Only `/api/usage` invokes the Pages Function, via `_routes.json`. Static
pages and provider-data requests remain unchanged. Review Analytics Engine
availability/pricing for the account before enabling the binding.
Cloudflare currently documents a Workers Free allowance of 100,000 data
points and 10,000 read queries per day; Pages Function requests also consume
the account's Workers request allowance. No paid upgrade is required for
this integration. Check the [current pricing](https://developers.cloudflare.com/analytics/analytics-engine/pricing/)
before enabling it rather than assuming these limits will never change.

In the Analytics Engine SQL API, aggregate with sampling weights:

```sql
SELECT blob1 AS event, blob2 AS provider, blob3 AS tool,
       SUM(_sample_interval) AS estimated_events
FROM ffo_usage
WHERE timestamp >= NOW() - INTERVAL '7' DAY
GROUP BY event, provider, tool
```

The endpoint is covered with a mocked dataset in unit tests. Do not send
real account information to verify it. No API tokens belong in browser code.

Multi-league management:
- **Gameday** shows every saved league's live matchup at once. It also shows
  cross-league alerts and a rooting guide, and refreshes every 60 seconds.
  - Saved leagues live only in this browser's localStorage. Connected leagues
    are added automatically and can be hidden.
  - Each card shows the standing line: rank, record, PF rank, and games
    back of or ahead of the playoff line.
  - Each card has a "Set lineup" button. The button and its alerts open that
    league inside the app.
- **Standings tab** has a sortable table: rank, record, GB, PF, PA, diff,
  streak, last 5, projected finish and playoff %. It marks the playoff cut line.
  - With two or more saved leagues, an "All my leagues" strip shows your place
    in each one. Tapping a league switches to it.
- **Playoff bracket**
  - The 3rd-place game is in its own row under the Championship column.
  - Teams that miss the playoffs get a consolation bracket that follows the
    league settings. Sleeper `playoff_type` 0 is a Toilet Bowl (losers
    advance, projected last place). Type 1 is a consolation bracket (winners
    advance). This was checked against completed Sleeper `losers_bracket`
    results.
  - ESPN and Yahoo default to a consolation bracket.
  - Byes are supported, along with placement games and tap-to-advance picks.

Power Rankings now includes solid completed-week standing trajectories and
dashed rest-of-regular-season standing-rank/cumulative-win forecasts. Both use
the existing validated Sleeper schedule simulation: actual opponents, actual
completed scores, 5,000 reproducible trials. Expected standing ranks are mean
trial ranks, not the separate legacy power-score ranking. All teams appear in
the final summary; chart highlights six including the selected roster. Imported,
unsupported-format and missing-schedule forecasts are explicitly unavailable.
No future player injury, bye or news adjustment is implied.
Every column header in both Power Rankings tables (trajectory summary and the
power table) is a sort button: first click puts the best value first (rank 1
first for rank columns, highest first otherwise), a second click reverses it,
and the chosen sort persists across re-renders. Records and all-play sort by
win percentage.
Luck Index = actual wins − expected wins, where expected wins come from true
weekly All-Play (each week, the share of other teams' scores you beat). It is
shown in wins (e.g. "+0.7 W") and only when completed weekly scores cover every
game played; otherwise "--". The old points-for-rank percentage is retired.
Matchup Simulator has its own week picker (kept in sync with the header week),
shows each team's manager and record, pairs Team B with Team A's scheduled
opponent for the selected week, and compares each roster's best possible lineup
by default (Out/IR/PUP/Suspended/Doubtful excluded, "Start" tags for players not
in the saved lineup, gain vs the set lineup). "Set lineups" compares the saved
starters instead.
Strength of Schedule player views (roster, top players, free agents) show each
week's Sleeper projection scored with the league's scoring settings plus a
window total; bye weeks count as 0 and missing feeds show "Proj --".
Matchup Simulator uses container queries so the lineup cards never overlap in
half-screen or narrow browser windows.

Team Grade displays photo-led active-roster position units and individual
player grades. For live current-season leagues, player grades blend 60%
rest-of-season projected points per scheduled game (Sleeper weekly projections
from the current week through the league's final playoff week, league scoring,
byes excluded) with 40% this season's league-scored points per game played,
then apply up to a ±8% remaining-schedule adjustment (positional defense
ranks). Players are ranked against every NFL player at their position; the
letter compares that rank with how many players at that position start across
the league (A top quarter, B top 60%, C startable, D up to 1.5x the line, F
deeper or no projected games). Unit grades compare a roster's top starters'
weighted value with the league average. Demo, snapshot, Yahoo, historical, or
failed projection loads fall back to weekly projections vs league-rostered
peers with a visible note. The headline grade remains this week's optimized
lineup. IR/taxi remain excluded. The full method and starter breakdown are
collapsed.

Optimizer shows unchanged starters expanded when no upgrades/open slots remain,
plus photo-led kickoff flags with team, position, projection, opponent, timing
and observed status/source links. No undocumented Sleeper news endpoint is used:
status observations and external player updates are not a verified news feed.
Waiver fit suggestions, bid queue and player table also use visible portraits.
Fit cards prioritize playable current-week candidates; unavailable profiles are
marked future depth rather than immediate priority coverage.
The Waivers "Rank by" control re-ranks the target table and chart by pickup
value (VORP), usage (touches + targets per game; QB rushes + pass yards/25 only
under the QB filter) or this week's projection minus season average. Usage and
trend modes include only players with real games played. Inbox recommendations
stay value-ranked. Every Queue button has a bid input pre-filled with the
suggested FAAB amount; the user can override it before queuing (Enter also
queues), and editing a queued player's input updates the claim in place.
Schedule portraits now highlight the highest three positive verified projections
from each active roster for the actual displayed schedule week, not roster order.

The desktop header's "Open Sleeper beside FO" (or ESPN) action activates compact
mode and requests a separate provider window in the same user gesture. Browsers
may open a tab or block pop-ups; the bar supplies a native provider-page link
and arrangement guidance. No iframe embedding or automatic window tiling.

The header week dropdown marks the verified live NFL week as "Week 8 · Current"
(using the feed's actual week). It adds no button or header row and preserves
the selected planning week. Historical league seasons and failed NFL-state syncs
show plain week labels rather than a guessed current-week marker.

Schedule & Coverage uses matchup cards with core-player portraits, per-week
optimized team projections and projected edges when full coverage is available.
Projection feeds are keyed by NFL season/week, never borrowed from the selected
header week's values. Missing schedule/projection/slot coverage withholds totals.
The repetitive "Published pairing" detail is removed; special ESPN multiweek
notes remain. Bye coverage uses colored week cards, with the photo availability
matrix and method details collapsed. Out/Doubtful apply only to the selected
current week; IR/PUP/Suspended remain excluded without a verified return date.
There is no public injury-assumption toggle. Questionable remains eligible.
Older workspace backups still import, but their injury-toggle preference is
normalized to this fixed UI policy.

Trade Finder starts with an explicit player-acquisition workflow: search another
roster's player, choose one/two-player offer size and generate up to six packages.
Packages meet an 85% model-value match, use a 6% two-player consolidation discount
and show both teams' selected-week lineup changes or explicit unavailability.
No acceptance probability or automatic transaction is implied. Review hands the
exact assets/teams to the existing Builder and revalidates ownership first.
Compact player surnames retain compound names and suffixes (Thomas Jr., St. Brown).

Side panel: Sleeper, ESPN and CBS forbid framing (X-Frame-Options/CSP
frame-ancestors), so the site never embeds providers or opens pop-up windows.
The header "Side panel" link goes to /side-panel, which explains how to install
the optional Chrome/Edge extension in `extension/` (zip in `downloads/`). The
extension shows `https://fantasyfo.com/?view=panel` in the browser side panel
with only the `sidePanel` permission. In panel mode the app hides share/side
panel links and shows "Open Sleeper league/draft", which posts the provider URL
to the extension; the extension accepts it only from fantasyfo.com, allows only
https Sleeper/ESPN/CBS hosts, and changes the current tab. The app accepts
handshakes only from its parent `chrome-extension://` origin. Outside the panel
the same action opens a normal new tab. Phones don't support side panels.

Draft Room has separate practice, manual draft-day, and read-only Sleeper modes.
Manual mode records every snake pick in order; undo/reset affect only its board.
Opening Draft Room while the connected Sleeper league is drafting starts following
by itself; a pasted Sleeper draft link works too. Picks are checked about every
3.5 seconds while the page is visible, at a new address each time because Sleeper's
cached copies were measured up to 35 seconds old. A failed check keeps the last
board, says how old it is and retries. Snake, reversal-round and straight-order
drafts, rookie-only pools, keepers and traded picks are supported; auctions and
defensive players are not.
`live-draft.js` ranks who to take by adding each player to your roster and playing
out 80 imagined weeks, with projections half from league-scored season totals and
half from draft position, a waiver-wire floor, the chance a player lasts to your
next pick, and a pull toward when players really go. Past missed games
(`data/missed-games.json`, nflverse rosters) are shown and count only slightly,
because they barely predict new injuries. Dynasty drafts use dynasty draft
position only. Practice and manual modes use the same advice.
No picks are submitted to Sleeper. Its API documentation requires commercial
licensing; this integration does not resolve that existing launch requirement.

Actual picks drive remaining-player recommendations, positional gaps, and the
existing partial ADP grade/model alternatives. Practice picks remain separate.
Regular-season and playoff schedule ratings are context only and do not change
draft scores. They require verified schedules and historical positional allowance
coverage from the weekly matchup loader, not the legacy seeded schedule grades.
Byes are excluded; missing opponents/evidence or unsupported scoring/positions
are Unavailable. Preseason current-season evidence may be insufficient. A higher
0–100 average means easier historical opponents, not guaranteed player output.

Player Analytics draws each player's face in a team-colored ring with their name
underneath, and transparent team logos for defenses. Table team logos (including defense avatars) have no
background fill, padding or circular clipping.

### Independent player comparison search

Reload also resyncs the saved Sleeper username or ESPN league IDs, restoring the
full league selector and selecting the saved league by provider/season/ID rather
than taking the first result. Roster, selected week and destination are retained.
Failed account syncing restores the saved snapshot with an explicit warning.
Yahoo/demo snapshots remain imports, not automatic live account connections.

Compare Players presents a photo/name preview and separate name/team search for
each player. Each side has up to six clickable photo quick picks plus a native
select for browsing up to 100 matches. Typing does not change either selection;
choosing a quick pick clears only that side's query. Position filtering remains
shared. Existing Compare links clear both queries and preload the exact players.
Each selection card combines the provider photo, NFL team/position, health,
league ownership, bye and kickoff status; analysis does not repeat player cards
or health/kickoff summaries. Photos fall back to initials when images fail.
Input normalization supports punctuation/accents consistently with
existing draft searches. Selection controls precede advice, and all existing
scoring, matchup, lineup eligibility, and source limitations are unchanged.

### Installable web app

`/install` provides Safari/iOS, Android, and desktop installation instructions.
The primary domain registers a root-scoped service worker, with a standalone
manifest and original PNG app icons (192/512, maskable, and Apple touch icon).
Footer Install app uses the browser prompt when offered, otherwise opens help;
it is hidden in standalone mode. No automatic installation pop-up is shown.

Only the self-contained offline page is stored in the service worker's Cache
Storage. App HTML/assets and provider requests are not cached by the worker;
navigation is network-first and HTTP failures stay failures. Network exceptions
show explicit offline guidance, not stale advice. Existing browser local saves
are unchanged. Offline fallback is available after a successful online worker
installation; it is not full offline functionality. App/browser storage may
differ on Apple devices. This is not an app-store release or cross-device sync.
Cloudflare `_headers` keeps worker/manifest revalidation enabled and prevents
hosting analytics or email transformations from altering the cached offline page.
The worker script URL is versioned as well, because zone caching can override
asset response cache headers. Redirected Pages offline responses are rewrapped
before delivery so Chrome accepts them during offline navigation.

### Inbox matchup and scoreboard

The dark theme uses slightly brighter green-gray surfaces and muted text.
The matchup is centered with teal/blue team panels, larger scores, gold VS,
and a restrained gradient border/background. League games and the disclosure
heading are centered too; leader highlighting remains green, and the layout
keeps 44px controls without adding explanatory banners.

The selected roster's actual fantasy matchup scores appear above Recommended
moves. Other head-to-head games are available in a compact League scoreboard
disclosure. Compare lineups routes to the exact two teams in Matchup Simulator;
no transaction or refresh control is added.

Scores use the loaded Sleeper, ESPN, or imported Yahoo data for the selected
league, season, and week. Zero/negative scores are preserved, missing or nonnumeric
scores show unavailable, Sleeper custom score overrides are respected, and
ambiguous pairings are excluded rather than inventing an opponent or bye.
Week changes suppress old scores until matching data loads. Loaded timestamps,
snapshot/demo labels, score-update errors, and ESPN multiweek matchup-period
totals are disclosed. These are points scored, not projections, and are not
claimed to be continuously live or final.

### Visual hierarchy and connected header

Connected leagues keep league, roster and week selectors visible, with provider
and account setup collapsed behind **Manage connection**. New/disconnected
visits show **Connect a league** expanded. Opening connection settings remains
respected during normal rerenders; changing providers reopens setup. Saved live
and imported/snapshot leagues use the same compact layout.

All 17 destinations have one 22px page heading, including the previously
uppercase-only analytics, optimizer, waiver, trade, matchup and schedule views.
Redundant category eyebrows are removed. Inbox puts week/roster context below
its title, retains source caveats in a plain disclosure, and removes the separate
“Your next moves” introductory card. The action cards remain, without an extra
outer bordered container. Disconnected visits still explain how to get started.
Inbox recommendations use a single vertical list, ahead of the game-day
checklist. Each row shows player imagery when available, move title, impact and
one review action. Start/sit point differences are explicitly labeled projected
gains. “Details” keeps explanations, confidence, comparisons, completion
and dismissal controls collapsed. Category filtering and the top-three/show-all
behavior remain unchanged; completed advice uses the same row layout.
Phone rows use smaller portraits, omit repeated category labels (while retaining
urgent warnings), and put Details and the review button on the same line.
Portfolio rows show status and affected roster counts instead of vague prose.
The kickoff check uses a short status with source caveats inside its disclosure.
Upcoming weeks show bye counts; individual names remain in the coverage details.
Start/sit advice compares players entering and leaving the starting lineup,
following any RB/FLEX or repeated-slot reshuffling. Moving two existing starters
between slots is not an action and cannot create an artificial projected gain.

Mobile tool controls wrap within the content width, including Waivers, Power
Rankings, Matchup Simulator and tracked-roster selectors. Wide tables retain
local horizontal scrolling and keyboard focus rather than widening the page.
Phone controls use 44px touch targets; supporting copy uses a consistent 12px
baseline. Chart selector labels are shortened without changing their modes.

The Optimizer puts lineup changes and open slots first. Unchanged starters are
collapsed and shown once each; projection totals and actual scores still cover
the whole lineup. RB/FLEX reshuffling is followed to identify the outgoing player.
Draft settings, strategy, grades and full board are collapsed so available picks
are reached sooner. The Draft Room and available-player table no longer create
nested vertical scrollers; the optional full board retains its bounded scroll.
On phones, position, team and age sit beneath each draft player's name instead
of occupying separate columns. Draft behavior, filters and saved settings remain
unchanged.

Inbox quality checks: the main queue contains active-league lineup, waiver and
trade decisions only. Cross-league exposure and roster observations remain in
Across your leagues with a direct review link; they do not fill action slots.
The queue can contain fewer than three actions. Existing done/dismissed states
still hide recommendations for the selected league, roster and week.

Lineup advice, the kickoff checklist and the Optimizer share availability
constraints and outgoing-player pairing. Out/IR/PUP/suspended and bye-week bench players are excluded, while locked
starters stay in their exact slots. Empty slots generate fill-slot advice when
an available positive-projection replacement exists. Locked injury flags do not
become impossible current-week move requests. These are projection-only upgrades,
not matchup-adjusted promises; unknown kickoff coverage remains explicitly warned.

Weekly waiver recommendations use the same roster-fit candidate pool independently
of the last Waivers screen filter. Only available, unlocked pickups with at least
0.5 optimized lineup points are proposed; the five largest gains in the candidate
pool are retained rather than evaluating only the first five candidates.
Reserve/taxi players are not treated as immediately available starters or as
active-bench drops that would free a roster spot. Review pickup opens the correct position
and pins/highlights the named player in Waivers; it does not queue a bid. Stale
pickup/trade links are revalidated before routing. Comparisons retain both player
IDs; trade links retain the selected roster and suggested partner.

Projection requests are bound to their requested league, season and week; late
responses cannot overwrite newer selections. Failed or empty responses explicitly
warn about unavailable coverage and discard old weekly stats rather than relabeling
them as current projections. Custom scoring preserves a computed zero instead of
falling through to a positive preset total. Available projection source notes
include season and week. Existing weekly matchup evidence still requires verified
opponents, supported scoring and sufficient completed-game coverage; missing
coverage does not receive a made-up rating.
Healthy roster-check status is a plain line rather than another bordered banner;
warning states retain their existing prominence. The connected phone header
keeps status, data details and sharing on one line.

### Compact sidebar

The sidebar and the phone menu list the same eight entries: **My Roster**,
**Gameday**, **Moves**, **Players**, **League**, **Season Wrapped**, **Draft Room**
and **Connect leagues**. `TOOL_FAMILIES` in `app.js` lists the views inside an entry.
Those views keep a hidden sidebar button, so shortcuts and saved tabs still open them,
and the menu marks the entry that holds the open view.
The sidebar uses system fonts, rounded inset selection, restrained shared accents,
original line icons and 48px targets.
The selected destination uses the app's accent with an inset marker, not a
second competing accent color. At widths up to 960px, a sticky native
44px picker with the same four option groups and direct Inbox/Draft options replaces the sidebar list.
Short phone landscape layouts keep that picker beside the content and compact
the provider controls to preserve the limited vertical space. On phones, the
account input and connection button share a bottom-aligned row rather than
leaving the button on a separate row. Portrait uses 44px input/button targets;
short landscape aligns provider, account and button on one compact row. Player Analytics
uses a responsive scatter plot (`analytics-chart.js`). A face and its name move
together, only a short way, with a connector to the exact spot; players without
room (and all but the top 14 on phones) are dots that name themselves on tap or
hover. Failed photos fall back to initials. Missing projections and estimated
season numbers are never plotted: when one axis has no data the chart becomes a
ranking of the other. Players who have neither played nor been projected are
left out unless an injury explains it. The sortable table below retains the full plotted-player values.
Desktop/mobile destination order is identical. User-initiated tool changes
reset the content's scroll position when switching sections, bring an offscreen
tool's start back into view without animated scrolling, and preserve the
provider/roster context and each tool's controls. Clicking an already active
tool does not reset its reading position. Keyboard activation focuses a named
tool panel; a skip link reaches the main landmark. The mobile picker stays
available while scrolling and retains focus for consecutive selections.
Automatic saved-state restoration does not use this user-navigation scroll path.
Core tools focus on lineup, pickup, trade, matchup, and upcoming coverage decisions.
Team grades, power rankings, and records/rivalries are in the bottom Extras group.
Weekly picks, historical standings, and secondary tables are collapsed.
Playoff Scenarios leads with the playoff bracket and current/projected standings;
a View dropdown in its header switches to "Odds & scenarios" (refresh + tables).

### Decision-first Inbox and integrated recap

**Schedule & Coverage** includes a fantasy league schedule above bye planning.
Choose any NFL week (1–18) and the entire league or selected team. Sleeper
loads published pairings on demand, not an expensive whole-season crawl.
ESPN uses its scoring-week-to-matchup-period mapping and labels multiweek
matchups rather than assuming a period equals a week. Explicit provider
unpaired entries are distinguished from missing or unresolved pairings.
Future playoff opponents may not be assigned yet. This view shows pairings,
not inferred final scores or simulated opponents.
Results are cached for one minute per league/season/week. Reload the page to
update data; there is no separate refresh action.
Failures are visible and clear the displayed rows. Saved/imported snapshots
use only supplied current pairings or completed-game records, never network
requests or invented future schedules.

GM Inbox initially shows at most three prioritized actions, with one primary
review button each. Explanations, comparisons, feedback, and data assumptions
are available on demand. Category filters run before the limit and Show all
keeps remaining actions accessible. Injury/bye alerts target current starters;
bench health remains visible in My Roster. Waivers must improve the optimized
lineup by at least 0.5 projected points. Trade-history and depth-only filler
are no longer generated as weekly actions.

Four upcoming week cards reuse the roster planner's slot coverage logic:
bye names, structural slot gaps, and unknown schedules remain distinct.
The coverage shortcut opens **Schedule & Coverage** for a full player/opponent
matrix and hypothetical add/drop testing. Current unavailable players are held
out; coverage is not a points forecast or a promise of future availability.

The standalone newsletter destination is replaced by a collapsed **League
recap** inside GM Inbox. It shows at most three highlights: latest loaded
completed-week top score, closest decided result (or ties), and the selected
roster's score versus other loaded scored teams. Zero and negative scores
remain valid. Missing results produce an unavailable message, not invented
news, projected upset claims, or duplicated action advice. Opening or updating
the recap loads completed results through the existing provider-aware records
loader. Snapshot/demo/partial coverage is labeled; full scores, standings, and
source details stay collapsed. Copy/download use the same short recap and
source note. Saved legacy issues remain available and are explicitly marked
as unverified archives; they are not relabeled as final results.

### Automatic league remembering

Normal refreshes automatically retain the last loaded league, selected roster
(by provider roster ID, not array order), selected week, and current section.
Successful league loads/imports store a separate reload snapshot in IndexedDB;
roster and view selections are stored synchronously in local storage.
Sleeper/ESPN reloads attempt to fetch current league data before restoring the
selected roster and view. Access/network failures retain an explicitly labeled
snapshot with the provider error shown. Yahoo imports and fictional demo data
remain snapshots and need re-importing for new data. No provider credentials
are saved. The last league reload copy takes precedence over a manual resume
copy. Explicit user/league connection links and `?resume=0` bypass both;
a matching provider link retains the saved league and roster, and an explicit
week overrides the saved week without discarding the workspace. A different
provider link starts that provider's connection flow.

The provider and its account text field are also saved synchronously on input,
independently of a successful connection or IndexedDB snapshot. Sleeper
usernames and ESPN league-ID lists are kept separately in this browser's local
storage and restored on reload/provider changes. An intentionally emptied field
stays empty. These values are not passwords or sign-in sessions and are not
exported in workspace backups. Storage/validation failures are shown explicitly.
Clearing browser storage removes these values. `?resume=0` also disables
account-field reads and writes for tests.

The Workspace & Backups tab and its manual save, download, and restore controls
have been removed. Automatic league/roster/week/view retention and local draft,
FAAB, Inbox, newsletter, and watchlist saves remain. Existing stored snapshots
are retained for compatibility, including a manual snapshot made before the
tab was removed. Old saved selections targeting the removed tab open My Roster.
Errors and non-live data are still identified in the snapshot banner.
Reconnect or re-import to update a snapshot. Storage remains device-local,
not cross-device account sync; browser eviction or clearing can remove it.

### Current week selection

Startup fetches the NFL season/week status before deriving player projections
and schedules, regardless of provider selection. A fresh page without an
explicit week uses the current NFL display week (or valid `week` field).
Valid `?week=1` through `?week=18` links take precedence before calculations;
invalid week links are ignored. Manually selected weeks and explicit links
are preserved on data retries while the current NFL week still updates.
Failed or invalid status is reported in season-source freshness; the app does
not mark an unverified default as a successful season sync.
Demo/import snapshots can explicitly select their own week without changing
the real current NFL week.

### Provider league refresh

Reloading the page resumes the saved connected league, checks player statuses
without relying solely on the 24-hour player cache, and loads provider rosters,
matchups and projections. ESPN refetches its league response. Selected roster,
week and tool are retained when still available. Failed reloads retain the
explicitly labeled saved snapshot and report the provider error. All manual
refresh/retry controls have been removed, including Inbox, portfolio, schedule
and live-score controls. Yahoo imports remain snapshots: re-import to update.

GM Inbox now includes a weekly briefing, projection provenance, roster risks,
and waiver comparisons against an optimized lineup with a bench drop candidate.
Recommendations do not submit provider transactions.

The Inbox emphasizes its action queue ahead of secondary panels. It shows the
top three matching actions, with a Show all / Show fewer control; category filters
run before the display limit so lower-ranked categories remain reachable.
Cards keep the recommendation, impact, and primary review shortcut visible.
Reasons, comparisons, confidence, and done/dismiss/feedback controls live under each card's
native disclosure. Portfolio signals, outcome performance, and closed actions
are collapsed by default, with counts where applicable. Wide desktops use a three-column
queue; mobile uses one column. Changing roster/week/league resets expansion.

### Player comparison

Open **Compare Players** in desktop or mobile navigation, or use **Compare
players** under an Inbox card's Details & options. Search by name or NFL
team and optionally filter position. Searches keep existing selections so you
can find a counterpart without losing the first player; results show up to 100
matches plus previous selections.

The comparison shows weekly projections, season PPG, model trade values,
ownership, injuries, byes, kickoff status, and signed metric differences.
Season PPG may be estimated and model values are not market prices. Source and
freshness warnings accompany the comparison.

For two rostered players, it compares optimized lineups with one starting and
the other excluded, provided they share an eligible starter slot. For a
rostered player and an unrostered player, it models
a one-for-one add/drop against the current optimized roster, in either
selection order. Known kickoff locks, ineligible slots, missing projections,
and opponents' ownership prevent inappropriate actionable scenarios. Unknown
schedule data cannot verify locks; provider rules and eligibility still need
confirmation. No transaction is submitted. Demo comparisons use only fictional
players. This is not a trade-package fairness model or a verified team grade.

### Explained team grades

Open **Team Grades** in desktop or mobile navigation, then choose a roster in
the header. The grade compares optimized weekly points against the mean of all
loaded rosters in the active league. Strength index = points / league average
* 100. Thresholds, before rounding: A >= 110, B >= 100, C >= 90, D >= 80, F < 80.
Tied totals share a rank. The view shows starter-group contributions, assigned
players, group averages, and priorities based on empty slots, below-average
contributions, and injury/bye flags.

This is a transparent weekly projection grade, not an independently calibrated
season, dynasty, draft, or championship assessment. Kickoff locks are ignored
for strength comparisons; IR and taxi players are excluded. FLEX contributions
depend on the optimizer's allocation rather than standalone positional depth.
Missing or invalid roster projections block grading; explicit zeros remain
zero and may reflect missing provider coverage. Two rosters and a positive
league projection baseline are required. Provider source warnings still apply.

### Personalized mock-draft plan

The **Draft Room** now includes a plan showing your next three snake picks,
unfilled model roster targets, and up to three available candidates with
need/ADP explanations. It recalculates from recorded mock picks and the existing
simulated opponent board as you pick, undo, reset, or change applied settings.
Standard and superflex starter targets share the existing draft-score model;
superflex targets two QBs. Dynasty age adjustments remain part of that model.

This is not a live-provider draft integration or a player-availability forecast.
Choose **Use League Settings**, then **Start / Reset Draft**, to apply exact
supported offensive/K/DEF starter slots, including flexible slots and leagues
without kickers/defenses. Unknown/IDP slots are refused instead of mapped to a
standard template. In keeper mode, valid saved keepers leave the player pool
and the selected roster's keepers count toward roster needs. A keeper whose
ownership changed is explicitly marked unverified and not applied. Keeper
costs remain a ledger only: no draft-round forfeiture, contract or auction
budget engine is implied. Scoring still uses reception-based presets rather
than every custom league bonus. No pick is submitted to a provider. Candidate
scoring is heuristic, not a calibrated draft grade. Demo drafts now exclude
the real player pool.

### Mock draft review and grades

**Mock Draft Grades** in the Draft Room reviews each recorded user pick:
ADP/source, roster fit at that turn, ADP value grade, and a higher-scoring model
alternative when one existed on the simulated board. Alternatives exclude
earlier picks but may include players selected on later turns. They are scored
again with your roster needs at that pick, independently of ADP grades.

Round value = (overall pick - current ADP) / team count. Grades use unrounded
values: A >= +1 round; B >= +0.5; C >= -0.5; D >= -1; otherwise F. The summary
grades the mean round value of rated picks and explicitly shows coverage.
Missing ADP is Unrated and excluded, never scored as zero. An in-progress mock
is labeled provisional. Positive round value means a later selection than ADP,
not proof that the player was a good pick.

The review uses current data, not saved draft-time snapshots, and can change
after an ADP import or player update. ADP date and compatibility with the chosen
scoring/format are not verified; confirm your CSV source. This remains a
mock-draft price/fit review, not actual-season outcome grading, keeper-cost
grading, or live-provider draft analysis.

Run `npm test` for local checks. Open `tests/optimizer-regression.html` for the
browser regression suite. Live provider access is not covered by local checks.

### Season records, rivalries, and fact lookup

Open **Records & Rivalries** to automatically load current completed results.
There is no in-tab refresh button. Reopening the section fetches again;
overlapping requests for the same league/season share one load. Loading state
is visible and exposed with `aria-busy`. Switching leagues loads the active
league without an older in-flight request replacing its display. Refreshing
the page retains the selected league/roster and reloads connected-provider data.
Saved manual workspaces and imports show their snapshot results instead of
silently claiming a live refresh.

Sleeper's automatic loader fetches prior regular-season weeks using verified NFL season/week status,
excluding the current week and fantasy playoffs. The selected display week
does not determine which games are complete. Requests run in batches of at
most six; each week requires complete roster coverage and valid paired scores.
Byes with no matchup ID are excluded. Failed weeks are explicitly listed, and
partial coverage is shown. A failed season-status refresh retains prior data
with a warning. Connected-provider results reload automatically after refresh;
snapshot backups can retain the previously loaded results.

The view calculates highest team score, closest non-tied game, largest margin,
and per-pair wins/losses/ties, point totals, and average signed margins. Zero
and negative scores are supported. Equal record scores/margins display the
first game in week/team-ID order. The fact lookup offers five fixed questions
answered directly from loaded games with season/source context; it is not a
free-form AI historian.

Head-to-head results use a heat map: read across a team's row for its W-L-T
against each column opponent. Cells include text records, game counts, and win
equivalent = (wins + 0.5 * ties) / games. Green indicates leading, amber
indicates trailing, and neutral indicates 50%; the legend shows exact bands.
No-meeting cells are labeled separately from winless records, and self cells
are disabled visually. Sticky team headers and a keyboard-focusable scrolling
region support wide leagues and mobile screens. Detailed points and margins
remain in an expandable table. Small samples and incomplete loads are not
predictions of future matchups.

Yahoo JSON roster imports may include an optional `completedMatchups` array:

```json
{
  "week": 1,
  "completed": true,
  "homeId": "1",
  "awayId": "2",
  "homeScore": 105.5,
  "awayScore": 104
}
```

Each array item needs a week from 1 to 18, explicit completion, finite numeric
scores, and different team IDs matching the 1-based positions in the imported
`teams` array. Multiple opponents per team/week and duplicate games are
rejected. User-supplied completion and completeness are not independently
verified. Demo results are fictional illustrations, not reconciled historical
standings.

The expandable **Verified scoring, expected wins & weekly awards** section
calculates all-play records from each week's loaded scores. Expected win
equivalents sum `(opponents outscored + 0.5 * tied opponents) / other scored
teams` for each week. Actual equivalents are wins + half of ties; scheduling
luck is actual minus expected. Legitimate zeros/negative scores are retained.
Byes and unloaded teams are not scored; incomplete coverage is not promoted
to a complete-season estimate. This section does not replace provider standings
or the older model-based Power Rankings tab.

Weekly completed-score awards include all tied top scorers, the scoring median,
the highest-scoring loss and lowest-scoring win (ties for awards included).
The scheduling-luck fact question explains the same formula and limitations.
These are deterministic score summaries, not generative narratives or skill
ratings, and no fantasy outcome is inferred from projections.

ESPN uses the same automatic loading flow, fetching `mMatchup` history with existing
session credentials. Each game needs an explicit regular-season classification,
a single scoring-week mapping ending before the provider's current scoring
period, numeric final scores, and a final HOME/AWAY/TIE result consistent with
those scores. Playoff/current/future games and byes are excluded; missing
metadata, multiweek totals, and unsupported tiebreaker overrides are reported.
The loader verifies league/season and roster IDs. A 401 or other refresh error
is explicit and retains prior results with a warning. Available schedule
completeness is not independently verified. Real access to private league
1174632430 remains blocked by ESPN authorization; normalization is fixture-tested.

The main heat map remains scoped to one league and season, keyed by team IDs.
The expandable **Career history & cross-season rivalries** panel automatically
follows Sleeper's `previous_league_id` chain when opened, up to 10 seasons.
Metadata IDs, descending years, unique season coverage, roster IDs and playoff
boundaries are checked. Loads stop on cycles, inconsistent metadata or provider
errors with explicit coverage messages; overlapping history loads are shared.
Each season uses the completed-game validation above, with at most six weekly
requests in flight. Failed weeks remain explicitly partial.

Career identities use primary Sleeper owner IDs, not matching names or roster
numbers. Renames and roster swaps preserve identities; replacements do not
inherit the predecessor's career. Missing owners and owners assigned multiple
rosters in one season are excluded, with counts and explanations. Current/end
of season ownership snapshots do not reconstruct midseason ownership changes
or allocate credit to co-owners.

Career tables show loaded seasons, W/L/T, games, tie-adjusted win equivalent,
points for/against, and cross-season rivalry heat maps. Four historical fact
questions cover most wins, highest weekly score, closest decided game and
most frequent rivalries, with source, season/week and partial-coverage warnings.
Latest team names label each career. Scores/margins tied for a record display
the first game by season, week, and roster ID; most-wins/most-meetings answers
include ties. This is a bounded linked-history record book, not a claim that
disconnected or older leagues are complete.
Loaded career history is included in workspace backup and reload snapshots;
older version-1 backups without this optional field remain supported.
Snapshot history is labeled non-live. ESPN/imported cross-season identity
mapping, championships, final finishes, streaks and median/multi-opponent formats
remain unimplemented.

Median/multi-opponent formats,
automatic multi-season traversal, and verified finishes remain future work.
Standings and projections are never substituted for game scores.

### Schedule-based playoff scenarios

Open **Playoff Scenarios**; trials run automatically. The bracket matchups use
lineup projections for the playoff weeks; tapping a team to advance it does not
change scenario trials.

Live inputs currently support Sleeper only: the current NFL regular season,
even 4-32-team leagues, 4/6/8 playoff teams, single-week rounds ending by Week 18,
no divisions/median games/byes. At least two completed weeks and at least one
remaining regular week are required. Fresh metadata and all regular-season
matchups are fetched (four weeks at a time); every team must have exactly one
known opponent per week and finite completed scores. Missing data, unsupported
rules, provider failures and inconsistent season/league IDs block output with
an explicit error. No incomplete or stale forecast is shown as a successful run.

Standings are reconstructed from completed regular-week scores, preserving ties
and negative scores. Current/future points are ignored, including any in-progress
week: those games are simulated in full. Seeds use win equivalents (wins plus
half of ties), then PF, then stable roster ID for exact ties. This is an explicit
scenario assumption, not automatic certification of provider tiebreakers or
custom standings overrides.

Each team's weekly score is an independent normal draw from its completed-week
mean and sample standard deviation, with a minimum standard deviation of 10,
rounded to cents. Negative scores remain possible. Future lineup changes,
injuries, NFL byes and score correlations are not modeled. Playoffs use those
same distributions, correct 4/6/8-team pairings and six-team first-round byes,
fixed/reseeded semifinals from fresh settings, and higher-seed exact-tie wins.
The fixed random seed makes identical inputs reproducible.

Results include every team's final seed distribution, qualification, bye,
finals/championship frequency, final win equivalents, and conditional
qualification frequency among trials in which it wins its next game (with sample
count). Conditional frequencies are not clinching guarantees or causal effects.
At 5,000 trials the worst-case sampling standard error is about 0.7 percentage
points; unmeasured model error can be much larger. These are uncalibrated
scenario estimates, not official odds, and do not replace older Power Rankings
approximations. Results are in-memory only, not workspace backup content.

Playoff Scenarios run automatically (5,000 trials, current league settings)
when the tab opens; "Refresh scenarios" reruns with a new random seed. There is
no demo forecast; non-Sleeper or unsupported leagues show "Scenarios unavailable".
If the tab opens while a saved snapshot is still shown, scenarios rerun once the
live league loads instead of keeping the snapshot error.

The playoff bracket is shown first, using league settings for team count, weeks
and fixed/re-seeded semifinals (no format overrides). "Current standings" seeds
by win percentage, then PF, then fewest PA. "Projected standings" seeds by
average simulated finish from the scenario trials (projected record before they
finish). Team cards show avatar, record and PF or projected wins, playoff-week
projected points and win chance; the user's team is highlighted, and a Reset
picks button appears after advancing teams. The Standings table lists every team
with record, PF, current seed, projected seed with movement arrows, projected
wins, playoff and title odds, with a dashed playoff cut line. The old
illustrative odds table was removed in favor of the simulated odds.

## Winning-tool readiness

These are ten essential decision-tool categories, not a proven market ranking or
a promise of winning. Browser regression fixtures exercise the calculations and
interactions below; they do not establish projection accuracy against future
NFL results.

### Draft preparation

| Tool | Verified behavior | Remaining limitation |
| --- | --- | --- |
| Scoring/format-aware rankings | Reception presets; standard/superflex models and exact supported league starter-slot needs | Not complete custom scoring or IDP draft support |
| ADP/value comparison | Imported CSV or supplied player ADP; source retained; absent ADP stays unavailable | No licensed/current consensus ADP feed or draft-time data snapshots |
| Snake mock draft | Correct reversing order; recorded user picks; simulated opponents; unique picks; local save/undo; saved keepers removed in keeper mode | Practice only: no connected live draft, round-cost forfeiture or auction engine |
| Roster-needs and next-pick plan | Standard/superflex or exact imported supported slots; retained players count toward needs; next three snake picks | No full keeper-cost, IDP or arbitrary custom scoring engine |
| Draft review | Actual mock pick versus available ADP; exact round-value grade thresholds; missing ADP excluded from summary | Measures ADP value, not team win probability, draft-time consensus or actual NFL outcomes |

### In-season management

| Tool | Verified behavior | Remaining limitation |
| --- | --- | --- |
| Start/sit and game-day checklist | Empty/ineligible/injury/bye starter flags; replacement review; known kickoffs; clock-crossing locks; locked starters stay in their exact slots and locked bench players cannot enter | Unknown kickoff coverage is explicit; official inactive lists and provider-specific lock rules take precedence |
| Waiver/FAAB planning | Owned-player exclusion; lineup gains; ordered claims; budget/fallback warnings; Sleeper remaining balance when total/used metadata is verified | Planning budget remains manually controlled; deadlines, other-provider balances, conditional execution and submission remain unavailable |
| Two-team trade analysis | Ownership, duplication, projection and kickoff validation; both eligible starting lineups before/after; collapsed ROS/playoff model estimates; cleared packages clear stale output | Assumes immediate availability; no provider roster-limit, deadline or processing-time validation; asset values are heuristics |
| Schedule and bye coverage | Published league pairings; incomplete-data warnings; multiweek roster gaps; add/drop coverage scenarios | Provider/input dependent; unknown schedules are not inferred as byes; unsupported playoff/provider rules remain explicit |
| Relevant player updates | Selected-starter status sources/check times in the kickoff checklist; watchlist status changes, including recoveries, observed on sync | Partial: no licensed injury/role/news feed, official active-list integration or closed-browser push service |

### Reliability and data boundaries

- Page reload checks the player database and preserves selected context when
  still available. Data caches and snapshot provenance remain explicit.
- The compact status line distinguishes demo/imported/saved snapshots, failed
  syncs, unverified projections, player statuses older than six hours, and
  rosters at least fifteen minutes old. A different league's last sync cannot
  verify the current roster.
- JSON requests time out after twenty seconds, including response-body reads,
  with endpoint-specific errors. Kickoff failures are visible in Data status;
  they do not silently certify players as unlocked.
- ESPN roster remapping updates exact injury statuses even for already-known
  players. Starter slots preserve empty positions rather than shifting players
  into the wrong slots. Matchups use supplied scoring-week mappings.
- Private ESPN access remains unresolved on the static site. Signing in does
  not bypass browser cookie/CORS restrictions, and league `953585675` has not
  been verified accessible. Never enter session-cookie secrets in this UI.
- Secure provider-supported authentication where available, licensed/current
  projection/ADP/news inputs, verified waiver metadata, and background delivery
  require additional data agreements and/or backend work. None is fabricated by
  these improvements.

## Independent FFWrapped capability inventory

Source: <https://ffwrapped.com/> (public feature descriptions reviewed for this
rollout). This is a functional comparison, not a claim of full parity. Private
and Premium workflows have not been independently exercised.

| Publicly advertised capability | This project's coverage | Remaining work |
| --- | --- | --- |
| Power rankings, standings, scoring, expected wins | Rankings/projections plus verified loaded-score all-play, weekly expected wins and scheduling luck in Records | Replace older ranking approximations and add verified historical weekly trends |
| Weekly reports, awards, storylines | Compact final-result recap integrated into Inbox; completed-score weekly awards in Extras | Broader provider result coverage; no invented news or projected upset claims |
| League-specific roster and player values | Partial: scoring and roster models | Audit scoring completeness and positional assumptions |
| Playoff/championship odds and likely seeds | Schedule-validated Sleeper scenarios with seed distributions, full title paths and conditional next-win qualification; bracket seeded by current or simulated projected standings | Calibrate scoring distributions; support more providers, tiebreakers, divisions, median games, byes, multiweek rounds and in-progress scoring |
| Trade comparison and mutually beneficial packages | Validated builder packages and both-team weekly starting-lineup changes; heuristic finder | Provider legality/processing rules, calibration and finder-model completeness |
| All-time records, finishes, head-to-head, rivalries | Season record book plus bounded Sleeper linked-season career records, owner-ID identity mapping and cross-season heat map | ESPN/imported career mapping, championships/finishes, streaks, disconnected seasons and broader provider rules |
| League Historian questions | Fixed season and career fact lookup over loaded scores with source/season context | Broader grounded questions, richer narratives and additional providers |
| FAAB planner | Ordered claims, fallback/budget warnings, outcome comparisons; Sleeper reported remaining balance | Other-provider balances, deadlines, conditional execution and authoritative reconciliation |
| Rate my team and player comparison | Dedicated player comparison, roster scenarios, explained league-relative weekly team grades with starter-group breakdowns | Validated historical production, calibrated season/dynasty grades, and provider-rule completeness |
| Weekly lineup analyzer | Partial: optimizer and kickoff locks | Provider rule verification and missing-input warnings |
| Dynasty analyzer | Partial: dynasty value/trade modes | Contract, pick, and long-term scenario validation |
| Draft grades and personalized draft plans | Mock plan; ADP grades; exact supported slots; keeper pool exclusion and roster needs | Actual draft imports/outcomes, draft-time snapshots, keeper-cost engine and live draft integration |
| Video recaps | Not implemented | Original shareable video generation and export |
| Sleeper, ESPN, Yahoo connections | Sleeper API; ESPN access-dependent; Yahoo file import | Secure backend/provider-supported authentication where available |

## Weekly positional matchups and start/sit guide

**Players → Weekly Matchups** is a dedicated tab that defaults to wide receivers,
with QB/RB/TE filters, all/selected-roster/unrostered scopes, player photos and
opponent logos. Startable projections are shown by default: QB >=14, RB/WR >=8,
TE >=6 projected points. Show all projections includes positive lower-output
players, labels them in muted gray and ranks them after players meeting the minimum.
The top 12 are ordered by projected points with the same capped matchup sensitivity
used by the start/sit guide, not matchup rating alone. This is illustrative, not
a new projection or calibrated scoring probability. Favorable (67–100), neutral
(34–66) and tough (0–33) ratings use green, amber and red with text labels.
Missing photos fall back to initials; missing opponent logos retain team text.
The shortlist links to the existing
Compare Players destination. **Compare Players → Who should I start?** presents
a projection-based lean with availability, known kickoff locks, positional
matchup evidence and verified season workload context. It distinguishes an
actionable roster comparison from informational comparisons of unowned or
opponent-owned players. The recommendation card appears only after two distinct
players are selected; there is no duplicate introductory start/sit banner.

Each player in that card also shows three things that sit beside the projection
and never change it. The season matchup rank comes from the `fan_pts_allow_*`
totals on Sleeper's defense rows (1st allows the most). Good and bad weeks come
from Sleeper's per-player weekly stats and projections on `api.sleeper.app`,
graded by weekly finish at the position. The team's expected points come from
`data/backfields.json`, and only favor a player when both are a QB or RB. A
matchup can tip a close call but cannot turn it into a clear pick.

The shared weekly-matchups module aggregates Sleeper's public enriched weekly
stat records from at most six prior completed NFL weeks (three concurrent
requests at most). It uses each record's historical team/opponent metadata, not
the player's current team, and only the active season and weeks before both the
selected week and current NFL week. Failed weeks, invalid metadata and missing
scores remain explicit. Verified sparse zero-point participants require played
snaps, all three unranked sentinels, no supplied fantasy totals and no scoring
counters; other missing scores invalidate that defense's game sample. Legitimate
zero and negative scores are preserved.

Ratings require three observed games per defense and 24 qualifying defenses.
Higher 0–100 percentiles mean easier positional allowances; tied defenses share
a percentile. Ratings use standard/half/PPR totals, not custom bonuses,
opponent-quality adjustments, individual CB assignments or weather/news inputs.
Confidence is sample-based (low at 3–5 games, moderate at 6), not calibrated
predictive confidence. Snapshot/demo/imported data receives no live rating.
Upcoming opponents must come from the verified schedule cache; seeded schedule
grades never enter this tool. Per-page results and in-flight loads are keyed by
season/selected week, so changing context cannot display a different week's
results as current.

When both matchup inputs exist, the start/sit guide shows a clearly labeled
sensitivity estimate: 25% of positional allowance deviation from the sampled
mean, capped at +/-10% of each weekly projection. This is a heuristic, not a new
forecast or an extra guaranteed edge; projections may already include matchup.
Missing either input leaves the recommendation projection-only. Injury/bye/
inactive-roster availability takes precedence; kickoff-locked players receive
no actionable recommendation. Workload is displayed as context, not awarded a
second numerical bonus. Close calls are labeled. The optimizer's scoring is
not modified by this model.

Browser source validation against public historical 2025 Weeks 1–6 returned
4,036 records and 32 qualifying WR defense ratings. This proves source shape
and browser accessibility, not future data availability or predictive accuracy.
Private ESPN auth, full custom scoring, keeper-cost rules, provider waiver
deadlines, licensed news and background alerts remain outside this release.

## Multiweek roster planning

Open **My Team → Schedule & Coverage**, select a roster in the header, and
choose a 2-, 4-, or 6-week window beginning with the selected header week.
Windows stop at Week 18. The weekly comparison shows starter-slot coverage,
remaining gaps, and the change from an optional unowned-player addition and
active-roster drop. No-drop additions assume a free roster spot.

The availability matrix shows byes, scheduled opponents, unknown schedules,
and current injury labels. Coverage reuses the lineup assignment engine with
equal player weights: one player cannot cover multiple slots, and FLEX and
superflex eligibility are respected. It measures **coverage, not points or
player quality**. IR, taxi, and draft picks are excluded.

Ranges distinguish coverage with known schedule/bye information from possible
coverage including unknown schedules. Missing games are not automatically
byes: a schedule-derived bye requires 17 reciprocal games across Weeks 1–18.
Only fetched/cached schedules for that league season, checked within 12 hours,
are used; seeded fallback schedules do not count as verified inputs.
Individual supplied schedule games can still be incomplete or corrected.

JSON player entries (including optional `freeAgents`) or CSV player rows may
include `planningByeWeek`, an integer from 1 through 18. This is an explicit
user-supplied snapshot assumption, not independently verified provider data.
It takes precedence over fetched schedules for that imported player. Demo
players have fictional bye snapshots to illustrate clashes.

The injury toggle either holds currently Out/IR/PUP/Suspended/Doubtful players
out for the entire window or ignores those exclusions. Questionable remains
eligible with a visible status. Neither mode predicts recovery. Planning does
not submit transactions or model future scores, roster limits, waiver
deadlines, FAAB cost, or kickoff locks. Use the optimizer for this week's
lineup decisions and verify moves with your provider. Search narrows the first
100 available-player matches while retaining the selected candidate.
Candidates must be active NFL players, not owned on any loaded league roster.
Duplicate normalized name/position aliases are conservatively excluded from
ownership/candidate lists, and imported candidates from other leagues are
excluded. This does not independently verify provider waiver availability.
Scenarios are temporary and reset when switching rosters or leagues.

This closes the initial browser-only multiweek coverage gap, not all remaining
FFWrapped parity gaps. Backend integrations remain deferred.

## Next releases

1. Extend manual workspace snapshots with opt-in autosave and broader saved scenarios.
2. Source-linked player news, timestamped recommendation explanations, and
   explicit missing-data states. News requires a licensed or permitted feed.
3. Visibility-aware score refresh and action deadlines. Background push
   requires a service worker and notification delivery infrastructure.
4. Expand multiweek roster planning with cross-provider outcome tracking.
5. Historical record book, rivalries, calibrated season/dynasty grades, actual-draft reviews, and
   validated simulation features from the inventory above.
6. Backend authentication, optional cross-device persistence, and video
   generation after architecture, provider permissions, and hosting approval.
# Public launch information

The main app has a compact, always-visible Privacy / Terms / Contact footer,
separate from optional monetization placements. Standalone information pages work
without JavaScript or provider requests, use the app's responsive styling, and
link back to the tools. Cloudflare Pages serves `/privacy`, `/terms`, and `/contact`.

The operator is Chavous Gwynn; the initial intended audience is United States
adults aged 18 and older. The public support address is support@fantasyfo.com,
whose inbound forwarding was verified by the operator. Forwarding is not a
sending mailbox: ordinary replies can disclose the destination email address.

The privacy notice covers localStorage/IndexedDB saves and clearing site data,
direct Sleeper/ESPN requests and images, hosting/logging, identifiers in shared
URLs, imports processed locally, and emailed support information. AdSense remains
disabled. Production checks found a Cloudflare-injected Web Analytics beacon;
the privacy notice discloses this hosting-level visit/performance measurement.
The source pages do not load the app or provider scripts. Public email anchors
use Cloudflare's `email_off` markers so contact works without email-decoding
JavaScript. Monetization configuration
now points to the published privacy page; future ads/tracking require another
policy and consent review. Terms describe estimated results, provider limitations,
local-save risks, and the fact that plans do not submit provider transactions.
These launch notices are not a legal compliance certification; legal review and
commercial data/image usage verification remain outstanding.

### Player Cards

Players > Player Cards (`?tool=cards`) has RB, WR, TE and Teams tabs. The older links
`?tool=backfields` and `?tool=downfield` open its RB and WR tabs. Position tabs rank the
selected roster, this week's opponent and the best free agents, or every team, with the
numbers that matter at that position. The Teams tab opens a game to show the backfield and
downfield cards described below. No league is needed for the every-team view.

The position tabs open on Cards: one card per team for that position, in the original Backfield
Cards layout (players, what stands out, who gets the work, matchup). Games with the person's own
players come first. Ranking is the second layout, listing players one by one.

Two things sit beside the projection and never change it:

- Role flag: the last three games averaged 30%+ more or less work than the projection
  assumes (and 3+ carries and targets for backs, 1.5+ targets for others). Checked on 2,725
  cases from 2021 to 2026 against Sleeper's weekly projections: the next game's work was
  closer to the projection 54-69% of the time, with no reliable scoring edge either way.
- Stadium and forecast: `scripts/game-weather.js` reads the National Weather Service, whose
  data is free for any purpose. (Open-Meteo's free tier excludes sites with ads.) Compared
  with calm, dry outdoor games above freezing, half-PPR points minus projection, 95% interval,
  2021-2026: wind 15+ mph -1.1 +/- 0.6 for WR/TE; rain or snow -0.9 +/- 0.6 for WR/TE;
  domes +0.5 +/- 0.4 for WR. Cold and all RB effects were not distinguishable from zero.
  These used weather recorded at kickoff, not forecasts.

### Backfield Cards

The backfield card shows both backfields of every game
in the current NFL week: league projection, a touchdown estimate, the last four
games of carries plus targets by situation, and blocking against the opposing
run defense. Projections and betting lines are treated as already including
matchup, so no card number is added on top of a projection.

`scripts/build-backfields.js` builds `data/backfields.json` from free nflverse
files (CC BY 4.0; attribution is on the page). `.github/workflows/backfield-data.yml`
runs it daily in season plus Thursday and Sunday, tests the output and commits it.
The build stops rather than publish when a completed game is missing. The file keeps
the first spread and total seen each week, so a card can show line movement.

The touchdown estimate fits team touchdowns to implied points, then splits them by
field-position-weighted opportunities over the games each back was active for. Backs
ruled out are removed and their share moves to the active backs. Every build replays
weeks 6 onward with only earlier data and publishes the error against a flat rate;
a test fails if the estimate stops beating it.

Not included: player prop lines (no free source allows a daily refresh of every game
without a key), and snaps or routes by down (not published free for 2026). Counts are
labeled as opportunities, and rows under 10 plays are marked.

### Downfield Cards

The downfield card shows every team's wide receivers and tight
ends in separate sections, with target and air-yards share, deep and end-zone targets, a
touchdown chance and separate "to WRs" and "to TEs" matchup ranks. `scripts/downfield-model.js`
writes `data/downfield.json` in the same scheduled job as the backfield data.

Downfield and Backfield Cards both rank the selected roster's players at each position,
optionally against that league's free agents, by this week or by the rest of the league's
season. Add and drop advice is Waiver Planner's own plan (Sleeper only), never a second
calculation. Role labels (`scripts/role-model.js`) separate lasting work from a one-week
spike, and the page shows what happened after each label this season.

### Pickup planner

Waiver Planner opens with "Best pickups this week": up to four add/drop moves for
each connected Sleeper league, ranked by how much each raises that league's best
legal lineup under its own scoring. Moves build on each other, starters such as a
weak defense can be the drop, and a drop that costs nothing this week falls on the
least valuable player. Players whose games started are never added or dropped. If most
of a roster has no projection, advice is withheld instead of treating it as zero.
It also shows backups, the opponent's best lineup and the free agent who would help
the opponent most. ESPN and Yahoo leagues are listed as not covered, because free
agents with league scoring are only loaded for Sleeper. Waiver status and claim
timing are not verified, and nothing is submitted.

### Loading screens

A league sync shows a loading screen with the current step out of five. The menu works
throughout: a tool picked mid-sync is highlighted and opens when the sync ends. On a
reload the saved league stays visible, with a small "Updating" notice, until fresh data
replaces it. League and week switches show the same notice. After 10 seconds the screen
says the sync is still working.

Trade Finder and Trade Database only calculate while they are open. Trade Database works
in short steps and shows its progress, so the page stays usable.

### Data notes

Scoring and projection sources sit in a closed "About the numbers" line below every tool,
and the nflverse credit sits under the backfield cards. A line above the tools appears
only when league scoring is incomplete. Trade, grade and compare results mention the
projection feed only when it is not live or not verified.
