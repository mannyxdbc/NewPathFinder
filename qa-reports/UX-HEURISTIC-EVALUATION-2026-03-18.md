# ScholarPath — Heuristic Evaluation
**Date:** 2026-03-18
**Evaluator:** Senior Product Designer (heuristic evaluation session)
**Method:** Nielsen's 10 Usability Heuristics + UX design principles
**Scope:** All user-facing pages and workflows

---

## Severity Scale
| Rating | Meaning |
|--------|---------|
| 🔴 Critical | Broken workflow or false promise — must fix before launch |
| 🟠 High | Significant friction, task failure risk, or trust erosion |
| 🟡 Medium | Noticeable pain point that degrades experience |
| 🔵 Low | Polish, consistency, or minor clarity issues |

---

## 🔴 Critical Issues

### C-1 — "Save & Decide" is a broken promise
**Location:** Home page → How It Works (Step 4) + Program detail page + Program cards
**Heuristic:** #1 Visibility of System Status, #4 Consistency and Standards

The fourth step of the entire value proposition — "Save & Decide. Save programs to your list." — is marketed on the landing page with equal weight to working features. But the Save button on every program card and every detail page is visually present, not greyed out, and when clicked: nothing happens. It's non-functional with no explanation.

This is worse than not having the button at all. A user who tries to save a program gets no feedback, no error, no "coming soon" message — just silence. They will either think the app is broken or assume their save worked. Either outcome erodes trust.

**Fix:** Remove Step 4 from How It Works entirely, or replace it with an actual feature ("Apply Now" or "Share"). Disable the Save button visually (greyed, `cursor: not-allowed`) with a tooltip: "Saving coming soon". Do not show a functional-looking button for a non-functional feature.

---

### C-2 — Hero stat "3 Programs compared" is a placeholder, not a real metric
**Location:** Home page → hero stats row
**Heuristic:** #1 Visibility of System Status, #6 Recognition Rather Than Recall

The hero has four stats. Two are real DB counts (Programs, Universities). One is a geography label (US+CA). One is a hardcoded "3" with the label "Programs compared" — this looks like a comparison feature metric that was mocked up and never replaced with real data. It signals to a careful reader that the product stats aren't trustworthy.

Compare: "X,XXX+ Programs" (dynamic) vs "3 Programs compared" (hardcoded) — the mismatch is jarring.

**Fix:** Replace "3 Programs compared" with a real differentiating metric (e.g., "Side-by-side comparison", "2 countries", "Free to use") framed as a feature label, not a number, OR track actual comparisons and display a real count. Remove "US+CA" as a stat — it duplicates the "CA & US" tag directly above.

---

### C-3 — Back button destroys filter state
**Location:** Program listing → Program detail → Back
**Heuristic:** #3 User Control and Freedom

User builds up a specific search: "PhD programs in Computer Science in Canada, format: full-time". They click into a program detail. They hit "← Back to Programs". All filters reset. They're back to 500+ programs with no memory of where they were.

This is the most common navigation pattern in the app and it actively punishes exploration. A user researching 8-10 programs will experience this pain repeatedly.

**Fix:** Persist filter state in the URL query string (e.g., `/programs?q=computer+science&country=CA&degree=PhD`). When navigating back, the URL restores the exact state. This also enables shareable filtered searches, which is a missing feature in its own right.

---

### C-4 — School filter will break at scale with a flat dropdown
**Location:** Programs page → School filter dropdown
**Heuristic:** #8 Aesthetic and Minimalist Design, #6 Recognition Rather Than Recall

With 78+ schools in the DB (growing), a flat `<select>` dropdown with school names becomes unusable. Users must scroll through an alphabetical list of university names to find one, with no search capability inside the dropdown. On mobile this is especially painful — native select pickers on iOS/Android are not designed for 100-item lists.

**Fix:** Replace the School dropdown with a searchable combobox/typeahead. Typing "UBC" instantly filters to 1 option. This is a well-established pattern (used by every modern flight search, job board, etc.). Alternatively, remove the School filter entirely since the main search bar already handles school-name queries.

---

## 🟠 High Severity Issues

### H-1 — Duration displayed in months instead of years
**Location:** Program cards, program detail page, comparison table
**Heuristic:** #2 Match Between System and Real World

Every duration value shows raw months: "48 months", "24 months", "60 months". Graduate applicants do not think in months. They think "2-year MBA", "4-year program", "5-year PhD". The current display forces a mental calculation every time.

**Fix:** Display as years when evenly divisible: "2 years", "4 years", "5 years". When not evenly divisible, show both: "18 months (1.5 years)". This is how every competitor (Poets&Quants, GradCafe, US News) formats duration.

---

### H-2 — No mobile compare flow
**Location:** Programs page on mobile (< 960px)
**Heuristic:** #3 User Control and Freedom

The side panel (Compare Tray) collapses entirely on mobile — the CSS sets `grid-template-columns: 1fr` below 960px and the compare tray disappears. Mobile users can add programs to compare but have no way to initiate the comparison or see what they've selected. The "Compare" button state on cards is the only indicator.

**Fix:** On mobile, add a floating "Compare (N)" action bar that sticks to the bottom of the viewport when 1+ programs are selected. Tapping it navigates to `/compare?programs=...`. This is the standard mobile pattern for multi-select + action (used by Airbnb, Zillow, etc.).

---

### H-3 — "Compare" in navigation creates a dead end
**Location:** Top navigation → Compare link
**Heuristic:** #1 Visibility of System Status, #5 Error Prevention

The top nav has a persistent "Compare" link. Clicking it without any programs selected takes the user to `/compare` which shows: "No programs selected for comparison" with a back button. This is a dead end — there's nothing to do except go back. Worse, a first-time user clicking "Compare" in the nav has no idea they need to add programs first.

**Fix:** Either (a) hide/disable the Compare nav item until programs are added to the compare tray, or (b) redirect `/compare` with no programs to `/programs` with an instructional toast: "Select up to 3 programs to compare them side-by-side". Show the compare count badge in the nav item when programs are selected.

---

### H-4 — Auto-generated program descriptions add noise, not signal
**Location:** Program detail → Description box, program card on hover
**Heuristic:** #8 Aesthetic and Minimalist Design

Every program description follows the template: "X program at Y University, specializing in Z." For example: "Computer Science program at MIT, specializing in Technology." This is pure template fill — it conveys zero information the user doesn't already know from the heading and pills directly above it.

The description box takes up significant vertical space, has a prominent blue left accent border (drawing attention), and contains content with no value. It's visual noise that trains users to ignore it — which then dilutes the signal value of other accented elements.

**Fix:** Remove the description box when the description is auto-generated (detect by checking if it matches the template pattern). Or: replace with a curated field. At minimum, don't draw attention to empty content.

---

### H-5 — "Freshness" terminology is jargon — no explanation provided
**Location:** All program cards (footer), program detail (banner), compare table
**Heuristic:** #6 Recognition Rather Than Recall, #10 Help and Documentation

The freshness system (Fresh / Aging / Stale / Unverified) is a meaningful data quality signal. But users seeing "Stale" or "Unverified" next to a program have no idea what those labels mean, what the time thresholds are, or what the implications are for data accuracy.

"Unverified" is particularly damaging. A sophisticated user will distrust the entire record. A less sophisticated user will ignore it. Neither is optimal.

**Fix:** Add a tooltip on hover (or a small `?` icon) that explains the system: "Fresh = verified within 90 days · Aging = 90–180 days · Stale = 180+ days · Unverified = not yet checked". The existing "About the data" panel in the sidebar is the right idea — make it linkable from the freshness pill.

---

### H-6 — Filter state not reflected in URL (no shareable searches)
**Location:** Programs page filters and search
**Heuristic:** #3 User Control and Freedom

Typing a search query, selecting filters, and building a specific program list produces a result that lives only in component state. The URL stays at `/programs`. The user cannot:
- Bookmark their search
- Share a filtered list with a friend ("here are the CS PhDs in Canada I'm looking at")
- Refresh without losing their search
- Use the browser back button to return to a previous search

This is a significant gap given the research workflow the product is designed to support.

**Fix:** Sync search query and filter values to URL search params using `useRouter` / `useSearchParams`. On page load, initialise state from URL params. This makes every filtered view bookmarkable and shareable with zero user effort.

---

## 🟡 Medium Severity Issues

### M-1 — Program cards are too dense
**Location:** Programs page → program card grid
**Heuristic:** #8 Aesthetic and Minimalist Design

Each `.pcard` surfaces 7+ data points inline: degree type, format, duration, tuition, avg GPA, avg GMAT, and a freshness pill — all in a tight flex wrap below the school/program name. For programs with missing data, this creates uneven gaps and ragged layouts. For programs with all data, it's overwhelming.

The card needs to answer one question quickly: "Is this worth clicking?" The current layout answers seven questions at once.

**Fix:** Reduce cards to 4 key stats max. A good shortlist: Degree Type · Duration · Total Tuition · Avg GPA. Move GMAT, format, and freshness to the detail page or to a collapsed "quick view" on hover/expand. Use visual hierarchy to make school name and program name dominant — they're currently the same visual weight as the data.

---

### M-2 — Logo has no identity — just a blue dot
**Location:** Navigation, footer
**Heuristic:** #4 Consistency and Standards

The ScholarPath logotype is "•" (blue dot) + "ScholarPath" in Libre Baskerville. The footer uses a blue 32×32 square with "S" in it — a different treatment. There's no consistent logomark. The serif wordmark is distinctive but fragile — it looks unfinished at small sizes and doesn't work as a favicon, app icon, or social preview.

**Fix:** Design a real logomark that works at 16px (favicon), 32px (navbar), and 256px (OG image). Even a refined lettermark "SP" with consistent treatment across nav and footer would be an improvement over the current inconsistency.

---

### M-3 — "CA & US" vs "US & Canada" — inconsistent geography labelling
**Location:** Hero tag, hero subtitle, nav, footer
**Heuristic:** #4 Consistency and Standards

- Hero tag: "CA & US" (Canada first, abbreviations)
- Hero H1 subtitle: "US and Canada" (US first, full names)
- Navigation About: "US + Canada"
- Footer: "US + Canada · MVP"
- Programs subtitle: "US & Canada"

Four different treatments of the same geography descriptor. Pick one format and apply it consistently. Suggested standard: "US & Canada" (matches what users search for, US first matches majority of content).

---

### M-4 — CIP codes surfaced to end users
**Location:** Program detail page → data fields (and potentially comparison)
**Heuristic:** #2 Match Between System and Real World

CIP (Classification of Instructional Programs) codes are a US Department of Education internal taxonomy system. "52.0201" means nothing to a graduate applicant. Showing this field makes the interface feel like an admin panel export, not a research tool.

**Fix:** Remove CIP code from all user-facing views. It can remain in the DB and admin exports.

---

### M-5 — Emoji icons on program detail feel inconsistent with the visual tone
**Location:** Program detail → Highlights section
**Heuristic:** #4 Consistency and Standards

The detail page uses emoji (📚 Duration, 💻 Format, 🎓 Credit Hours, 💰 Tuition) in the Highlights box. These are stylistically inconsistent with the rest of the app, which uses no emoji in its design system — just clean text, mono labels, and colored dots. On Windows, emoji render differently than on macOS, creating platform-specific inconsistency.

**Fix:** Replace emoji with either text-only labels (consistent with the data section format below) or with SVG icons that match the app's visual language. The description-box + highlights-box section could be consolidated into the section-grid below it.

---

### M-6 — "Want to Get Involved?" on About page goes nowhere
**Location:** About page → CTA section
**Heuristic:** #5 Error Prevention, #3 User Control and Freedom

The About page ends with an advisor-style card: "Want to Get Involved?" with a Browse Programs link. There's no email, no form, no actual mechanism to get involved. The "Community Driven (coming soon)" feature also has no definition or timeline. These are dead ends dressed up as calls to action.

**Fix:** Either add a real email or contact form, or remove the CTA entirely and end the About page with the Browse Programs link directly. Don't prompt users to take action when there's no action to take.

---

### M-7 — `highlight-text` uses hardcoded `"Inter"` font
**Location:** `app/globals.css` line 418
**Heuristic:** #4 Consistency and Standards

```css
.highlight-text { font-family: "Inter", -apple-system, BlinkMacSystemFont, sans-serif; ... }
```

This hardcodes Inter despite the design system using `var(--sans)` (Outfit) for body text. Inter is imported in the CSS but is not the primary body font. This means Highlights text renders in a different typeface than all surrounding body text — a subtle but real inconsistency visible on close inspection.

**Fix:** Change to `font-family: var(--sans);`

---

### M-8 — No breadcrumb on program detail — context is lost
**Location:** Program detail page
**Heuristic:** #1 Visibility of System Status

A user who arrives at a program detail page via search (from Google, a shared link, etc.) has no navigational context. The "← Back to Programs" button implies there's a programs list, but there's no sense of hierarchy. For SEO and deep-link UX this matters — the user doesn't know where they are in the app's structure.

**Fix:** Add a breadcrumb: `ScholarPath / Programs / [Program Name]` using a simple `<nav aria-label="breadcrumb">`. This is 3 lines of HTML and meaningful navigational clarity.

---

### M-9 — Empty compare state is a dead end, not an onboarding opportunity
**Location:** `/compare` page with no programs
**Heuristic:** #9 Help Users Recognize, Diagnose, and Recover from Errors

The empty compare state shows: "No programs selected for comparison" + "Add programs from the search page to compare them side-by-side" + a "Browse Programs" link. This is functional but cold. A first-time user landing here doesn't understand the compare workflow at all.

**Fix:** Use the empty state as mini-onboarding. Show the 3 empty slots with instructions *inside* each slot: "Search for a program and click Compare to add it here." Show a visual of what a filled comparison looks like. Turn a dead end into a discovery moment.

---

## 🔵 Low / Polish Issues

### L-1 — How-it-Works step numbers are decorative but visually weak
**Location:** Home → How It Works section
The step numbers (01, 02, 03, 04) use `--ink-4` (#5a5a5a) — the same muted gray used for secondary labels. They should be more visually distinctive since they're the primary visual anchor of the section. Consider `--accent` color or a light background pill to make them feel like actual step markers.

---

### L-2 — `.how-title` "How ScholarPath Works" is nearly invisible
**Location:** Home → How It Works heading
```css
.how-title { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.14em; color: var(--ink-4); }
```
This section title is 12px, muted gray, all-caps mono — it reads as a label, not a section heading. Given this is the secondary value proposition section of the landing page, it deserves better hierarchy. Users who scroll past the hero need a clear visual signal that a new section has started.

---

### L-3 — `btn-secondary` ("See how it works") border is too faint
**Location:** Home → hero CTAs
The secondary CTA uses `border: 1px solid var(--rule)` (#e0dbd2 on the paper background). The border is barely visible — the button looks borderless. On the light paper/grid background, the `btn-secondary` nearly disappears. It should use `--border-ui` (#767676) or `--ink-4` to match the search input treatment.

---

### L-4 — "CA & US" tag on hero and footer "US + Canada · MVP" both feel like dev labels
**Location:** Hero tag, footer
"CA & US" as a pill looks like a test label or ISO code placeholder rather than a geographic brand statement. "US + Canada · MVP" in the footer is equally developer-ish — end users shouldn't see "MVP". Consider "Beta" or remove the stage label entirely.

---

### L-5 — Comparison table "Remove" button is close to accidental activation
**Location:** Compare page → table header per program
The "Remove" button sits immediately below the program name link in each column header. On a touch device, tapping on the program name risks accidentally hitting Remove. The button has no confirmation — the program is removed immediately with no undo.

**Fix:** Add 8px more margin between the program name link and the Remove button. Consider adding a brief undo snackbar ("Program removed — Undo") for 3 seconds.

---

### L-6 — `gmat_gre_required` displays as "Required" badge but "Not Required" as plain text
**Location:** Compare page → APPLICATION section
```jsx
{reqs?.gmat_gre_required ? (
  <span className="cmp-badge amber">Required</span>
) : (
  <span className="cmp-val">Not Required</span>
)}
```
The conditional checks for truthiness, but `gmat_gre_required` is a TEXT enum ('required', 'optional', 'waivable', 'not_accepted') — not a boolean. `'optional'` is truthy and will display the amber "Required" badge incorrectly. Also, the values 'waivable' and 'not_accepted' are never handled.

**Fix:** Switch to an explicit map:
- `'required'` → amber badge "Required"
- `'optional'` → neutral "Optional"
- `'waivable'` → green "Waivable"
- `'not_accepted'` → plain "Not accepted"
- `null/undefined` → "N/A"

---

### L-7 — Footer "Documentation" and "Support" links are dead
**Location:** Footer → Resources column
These links have no `href` or point to `#`. Clicking them does nothing or jumps to page top. Until real docs or a support mechanism exists, remove these links — or replace with real destinations (GitHub Issues for support, the README for docs).

---

### L-8 — Privacy Policy and Terms of Service links are dead
**Location:** Footer → legal strip
These are standard legal requirements for any user-facing product collecting any data. Even if they're boilerplate, they should exist as real pages. Empty links erode trust disproportionately because users who click them are specifically looking to trust the product.

---

### L-9 — Scrollbar styling is webkit-only
**Location:** `globals.css` lines 49–52
Custom scrollbar styles (`::-webkit-scrollbar`) only apply in Chrome/Edge/Safari. Firefox users see the default OS scrollbar, which contrasts with the refined design aesthetic on webkit browsers. Not a functional issue but a visual consistency one.

---

### L-10 — "avg GPA" displayed with inconsistent decimal places
**Location:** Program cards, comparison table
GPA values can appear as "3.5", "3.0", "3", or "3.20" depending on DB value and JS number formatting. Standardize to always show 2 decimal places for GPA (3.00, 3.50, 3.80). Use `.toFixed(2)` when displaying GPA values.

---

## Workflow Walkthroughs

### Workflow 1: First Visit → Find a Program → Apply
1. User lands on homepage ✅ Clear value prop
2. Clicks "Browse Programs →" ✅ Works
3. Sees 500+ programs with no filter applied ⚠️ Overwhelming — should default to a curated or recommended subset, not everything
4. Tries to filter by School ❌ Dropdown with 78+ schools is unusable
5. Types in search ✅ Fuzzy search works well
6. Clicks a program ✅ Detail page loads
7. Reads program info ⚠️ Auto-generated description adds no value
8. Hits "Save" ❌ Nothing happens
9. Hits back ❌ All filters reset
10. **Outcome: Frustrated, lost their place, didn't accomplish task**

### Workflow 2: Compare 3 Programs
1. User selects 3 programs from list ✅ Tray updates
2. Clicks "Compare 3 Programs →" ✅ Works
3. Comparison table loads ✅ Data displayed correctly
4. Notices "Required" badge on GMAT for optional program ❌ Bug (L-6)
5. Wants to add a 4th program, goes back ❌ Filter state lost
6. Removes one program from compare ✅ Works, but no undo
7. Copies URL to share ✅ URL params work — this is good
8. **Outcome: Compare feature works but rough edges undermine confidence**

### Workflow 3: Mobile User
1. Lands on homepage ✅ Hero renders OK
2. Goes to Programs ✅ Search works
3. Taps compare on 2 programs ⚠️ No feedback that tray exists
4. Tries to find compare tray ❌ Side panel is hidden
5. Can't initiate comparison on mobile ❌ Dead end
6. **Outcome: Core compare feature is completely inaccessible on mobile**

---

## Priority Summary

| # | Issue | Severity | Effort |
|---|-------|----------|--------|
| C-1 | Save button — broken promise | 🔴 Critical | Low |
| C-2 | Hardcoded hero stat "3 Programs compared" | 🔴 Critical | Low |
| C-3 | Filter state lost on back navigation | 🔴 Critical | Medium |
| C-4 | School filter unusable at scale | 🔴 Critical | High |
| H-1 | Duration in months vs years | 🟠 High | Low |
| H-2 | No mobile compare flow | 🟠 High | Medium |
| H-3 | Compare nav dead end | 🟠 High | Low |
| H-4 | Auto-generated descriptions | 🟠 High | Low |
| H-5 | Freshness labels need explanation | 🟠 High | Low |
| H-6 | No shareable filtered searches | 🟠 High | Medium |
| M-1 | Program cards too dense | 🟡 Medium | Medium |
| M-2 | Inconsistent logo treatments | 🟡 Medium | Medium |
| M-3 | "CA & US" label inconsistency | 🟡 Medium | Low |
| M-4 | CIP codes shown to users | 🟡 Medium | Low |
| M-5 | Emoji in highlights | 🟡 Medium | Low |
| M-6 | "Get Involved" dead end | 🟡 Medium | Low |
| M-7 | Inter font hardcoded in CSS | 🟡 Medium | Trivial |
| M-8 | No breadcrumb on detail page | 🟡 Medium | Low |
| M-9 | Empty compare state needs onboarding | 🟡 Medium | Low |
| L-1–10 | Polish items (see above) | 🔵 Low | Low–Trivial |

---

## What's Working Well (Keep)

- **Fuzzy search** — multi-term, abbreviation-aware, fast. Best feature in the app.
- **Freshness system** — correct concept, just needs better communication.
- **Compare URL params** — shareable comparison links are smart and technically solid.
- **Design system** — the color palette, typography scale, and spacing rhythm are cohesive and professional. The warm paper neutrals + blue accent is distinctive.
- **Sticky search + filters** — stays accessible while scrolling through results.
- **Comparison table layout** — section grouping (BASICS / TUITION / ADMISSIONS / APPLICATION / DATA) is the right information architecture.
- **Accessibility foundations** — skip link, ARIA labels, focus-visible, sr-only, reduced motion. Good bones.
- **Infinite scroll** — smooth, throttled, doesn't interrupt reading.
- **"Best value" highlighting** in comparison table — green highlight on lowest tuition is immediately useful.
