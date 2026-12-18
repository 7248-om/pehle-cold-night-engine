# Frontend overhaul plan · `frontend/complete-overhaul`

Status: **proposal, waiting for approval.** Backend, API, replay clock and demo data stay as they are.

## 1. Product experience: "Night Desk"

Today the app is a set of tabs full of stacked panels. The judge has to work out the story alone. The new app is a **night operations desk** that tells one story:

> **One cold night. Three decisions before dawn.**
> Farmers protect crops at 21:00, shelters prepare at 00:00, volunteers move blankets at 03:00, all from the same uncertain forecast.

Every screen answers three questions at the top: **what time is it, who must act now, and what is still unresolved.** Details stay one click away instead of being stacked on the page.

## 2. Visual direction

- **"Before dawn" sky.** The header and clock rail shift from deep night navy to a dawn amber as the replay moves from 21:00 to 05:00. The time of night becomes something you can see. This is a CSS custom property set from the clock; the colour change is instant under reduced motion.
- **One colour per audience, used everywhere:** farmer = green, shelter = amber, volunteer = violet. Each colour always comes with an icon and a word, never colour alone.
- **One status vocabulary:** Waiting · Open · Done · Cleared · Closed. Each has a fixed chip style and icon.
- **Type:** system UI stack plus Devanagari-capable fallbacks (`"Noto Sans Devanagari", "Nirmala UI", "Kohinoor Devanagari"`). No web-font download. Hindi is set 10–15% larger than Latin text at the same level.
- **Calm surfaces:** white cards on a cool grey page, one elevation level, one radius, an 8 px spacing scale. Drama goes only in the header, the decision cards and the race.

## 3. Screen structure

```
┌ App shell ───────────────────────────────────────────────────────────┐
│ Skip link · Header: Pehle · पहले | SIMULATED badge | Story | Reset     │
│ Clock rail (sticky): 21:00 ─●─ 22:00 ── 00:00 ── 03:00 ── 05:00       │
│   three lanes under the rail: farmer / shelter / volunteer windows   │
│ Primary nav: Overview · Forecast · Farmer · Community · Dispatch · Report │
├──────────────────────────────────────────────────────────────────────┤
│ Screen content                                                       │
│ Footer strip: How it runs · AWS calls · data age                     │
└──────────────────────────────────────────────────────────────────────┘
```
On phones the nav becomes a bottom tab bar with icons and short labels, and the clock rail becomes a compact time picker with prev/next buttons.

## 4. The strongest new ideas

1. **Overview / command centre (new default screen).**
   - Three large **Decision cards**. Each shows the audience, the action, the current score against its cutoff on one small bar, the state chip, the first trigger time, and a "Go" button to that screen.
   - A **Night journey** stepper: Forecast → Farmer alert → Confirmation → Shelter prep → Volunteer delivery → Dawn report. Each step shows its live status at the current replay time.
   - A KPI row: alerts confirmed x/8 · flagged · blankets covered 15/27 · bundles reserved.
2. **Cutoff ladder (forecast screen).** One 0–100% axis with the three cutoffs (20/35/50%) marked, and the score from each capture (21:00, 00:00, 03:00) plotted as it moves up. You can *see* why the farmer acts first and volunteers last. It's built from data the decisions already return; it says "model agreement", never "probability of frost".
3. **Night timeline as the backbone.** The current `NightTimeline` is redrawn as three audience lanes under the clock rail. Action windows are shaded bands; alerts, reminders, flags, confirmations, claims and deliveries are labelled markers.
4. **Visible race and reroute.**
   - In dispatch, two volunteer cards (Isha, Kabir) point at bundle B1. After the race, the winner card shows "✓ Reserved B1".
   - The other shows "B1 taken" with an arrow to B2, plus the existing reroute reason ("going to North fields, priority 2").
   - The stock count animates 10 → 5. Under reduced motion it's a still state change.
5. **Hindi-first farmer phone.**
   - A real device frame with large Devanagari text. "सुनें · Listen" is the main action and a 56 px "हो गया · Done" the confirmation.
   - A clear confirmed state: green tick and time.
   - The tools (keypad, SMS preview, offline switch, large text, simple view) move to a labelled tray beside or below the phone.
   - An "As the coordinator sees it" panel gives the English meaning, so judges understand the Hindi.
6. **Guided demo mode, upgraded.** The existing story mode becomes a presenter rail with 7 beats: who acts first → Sita's advisory → midnight follow-up → blanket shortage → the race → what changed → dawn report.
   - It has a progress bar, ←/→ keys, and a highlight ring around the one control to press in each beat.
   - Beats still only navigate. The presenter presses the real button, so the demo stays deterministic and honest.

## 5. Current screens, improved

| Screen | Change |
| --- | --- |
| Forecast (Cost-Loss) | Order: cutoff ladder → forecast band chart → "What changed" → one-rule comparison. What-if, three crops and mild night go under one "Explore further" group, collapsed. |
| Farmer | As in §4.5. The farmer picker becomes named cards (Sita · potato, Pooja · wheat…), not a bare select. |
| Community | KPI header with a progress ring for confirmations. Follow-up queue as prioritised cards (flagged first) with status chips and times. Next actions and call list side by side on desktop. Draft-Hindi switch kept. |
| Dispatch | Three sections: **Need** (shelter gauges: beds, blankets short), **Plan** (zone ranking + blanket plan + map), **Act** (volunteer console with the race, pickup/deliver/receipt, approval gate). Role switch shown as "Acting as: Coordinator · Isha · Kabir". |
| Report | The dawn report gets its own screen, the end of the story, with print and JSON download kept. |

## 6. Reusable components (`src/ui/`)

`Button` (primary/secondary/ghost, loading state) · `Card` · `Section` (heading + description + actions) · `StatusChip` · `AudienceTag` · `Kpi` · `ProgressBar` / `ProgressRing` · `Disclosure` (accessible details/summary) · `Tabs` · `EmptyState` · `ErrorPanel` (message, code, Retry) · `Skeleton` · `Toast` (single live region) · `OfflineBanner` · `SimulatedBadge`.

Shell: `AppShell`, `ClockRail`, `PrimaryNav`, `PresenterRail`.

Business logic stays in small pure `.js` modules with tests:
- `journey.js` (journey step states)
- `kpis.js` (overview numbers)
- `cutoffLadder.js` (points and crossings)
- `raceView.js` (winner/loser/reroute view from dispatch + last claim result)
- `sky.js` (clock → sky colour stop)

## 7. Responsive strategy

- Mobile-first CSS grid, with breakpoints at **480 / 768 / 1100 px**.
- Checked at 375 × 812, 768 × 1024 and 1280 × 800.
- Tables become stacked cards under 768 px. The two-column layouts (dispatch, community) collapse to one column.
- Bottom tab bar under 768 px, with safe-area padding. No horizontal scroll at 375 px, which Playwright already checks.

## 8. Accessibility strategy

- Skip link; landmarks (`header`, `nav`, `main`, `footer`); one `h1`, with `h2` per screen.
- `aria-current="page"` on the nav and `aria-current="step"` on story beats.
- Visible `:focus-visible` ring token on every control, and 44 px minimum targets.
- One polite live region for results ("B1 reserved by Isha") and an assertive one for errors.
- Colour is never the only signal. Contrast is AA, checked by axe.
- `lang="hi"` on all Hindi, and `prefers-reduced-motion` turns off the sky and race animations.
- Keyboard: every action reachable in order; ←/→ only in story mode, never while typing in a field.

## 9. Loading, error, empty, offline, retry

| State | Behaviour |
| --- | --- |
| First load | Skeleton cards in the real layout (no blank page) |
| Tick change | The old content stays visible, dimmed, with "Updating to 03:00…"; controls lock |
| Read-only preview | Banner: "Earlier time, read-only. Reset demo for a live run." |
| API unreachable | `ErrorPanel` with "Start the local server: ./scripts/demo.sh" and Retry; existing `serviceNotice` logic reused |
| 409 conflicts | Shown as a normal outcome (the race), not as an error |
| Empty | e.g. "No one is waiting for follow-up", "No active pickups. Pickups open 03:00 IST" |
| Browser offline | `OfflineBanner` (from `navigator.onLine`), separate from the simulated farmer-phone offline switch, which stays labelled "simulated" |
| Success | Toast plus an inline confirmed state; nothing disappears silently |

## 10. Testing and visual QA

- All current `node --test` suites keep passing. New tests cover `journey`, `kpis`, `cutoffLadder`, `raceView`, `sky` and the nav/story mapping.
- Playwright:
  - Update the golden path to the new nav.
  - Add the Overview, the race reroute (winner + B2 offer visible) and the presenter rail with keyboard.
  - Add a **tablet** project next to desktop and phone.
  - Run axe on all six screens.
  - Must pass twice in a row on a fresh API.
- Manual pass in the browser:
  - full demo at 1280 / 768 / 375
  - keyboard-only run
  - focus visible
  - zero console errors
  - text overlap/clipping check on SVGs (the same `getBoundingClientRect` check used for the zone map)
  - print preview of the report

## 11. Files likely to change

- **New:**
  - `src/styles/tokens.css`, `src/styles/base.css`, `src/styles/components.css`
  - `src/ui/*.jsx`, `src/shell/*.jsx`
  - `src/screens/OverviewScreen.jsx`, `ForecastScreen.jsx`, `FarmerScreen.jsx`, `CommunityScreen.jsx`, `DispatchScreen.jsx`, `ReportScreen.jsx`
  - `src/CutoffLadder.jsx`, `src/RaceView.jsx`
  - `src/journey.js`, `src/kpis.js`, `src/cutoffLadder.js`, `src/raceView.js`, `src/sky.js` + tests
- **Changed:**
  - `src/App.jsx`: shrinks to data/state orchestration; screen JSX moves out, inline styles go.
  - `src/replayConfig.js` (tabs), `src/story.js` (7 beats)
  - Restyled: `StoryBar.jsx`, `NightTimeline.jsx`, `FarmerPhone.jsx`, `CommunityDashboard.jsx`, `Fulfillment.jsx`, `BlanketPlan.jsx`, `ZoneRanking.jsx`, `DawnReport.jsx`, `NightOverview.jsx` (absorbed into Overview)
  - `theme.css`, `night.css`, `community.css`, `zones.css` (folded into the token system)
  - `e2e/golden.spec.js`, `playwright.config.js`
- **Docs:** `content/demo_script.md` (new screen names), README screenshots list.
- **Unchanged:** everything in `backend/`, `infra/`, `apiClient.js` behaviour.

## 12. Implementation order

1. Tokens, base styles, UI primitives.
2. App shell: header sky, sticky clock rail, primary nav (bottom bar on phones); split `App.jsx` into screens with no visual change in behaviour.
3. Overview screen (decision cards, journey, KPIs).
4. Forecast screen with cutoff ladder; timeline lanes.
5. Farmer phone redesign.
6. Community screen.
7. Dispatch screen with race/reroute view.
8. Report screen and presenter rail (7 beats).
9. Loading/error/empty/offline states across screens.
10. Responsive and accessibility pass.
11. Tests, Playwright, manual QA at three sizes; demo script update.

After each step the golden-path Playwright test must still pass, so the demo is never broken mid-way.

## 13. Acceptance criteria

- [ ] A first-time viewer can say who acts when, and why, from the Overview alone.
- [ ] The H4 golden path gives the same numbers as today: 1/8, 7 flagged, 15 of 27 / 12 still needed, Isha or Kabir wins B1, the other is offered B2 with its reason, stock 10 → 5, report 1 of 8.
- [ ] Every screen keeps the "simulated" label. No new accuracy claims; "model agreement", not "frost probability".
- [ ] No horizontal scroll and no overlapping text at 375, 768 or 1280 px.
- [ ] Keyboard-only run of the whole demo works with visible focus throughout.
- [ ] axe: no serious or critical violations on any screen.
- [ ] No console errors during the demo.
- [ ] All node tests, the build and Playwright (×2) pass; no new runtime dependencies.
- [ ] No inline `style={{}}` left in screen components; colours and spacing come from tokens.
- [ ] Every button does something real; no placeholders.

## 14. Risk to name up front

Feature freeze is **Sunday 20 Dec, 12:00 IST**. This is about 1.5–2 days of focused work. Mitigations:
- Build in the order above.
- Keep Playwright green after every step.
- Stop at a clean step if time runs out. Steps 1–3 alone already change how the demo looks.
- `main` keeps the current working demo until this branch is merged.
